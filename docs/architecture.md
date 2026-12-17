# Architecture

## 1. Layered architecture

The application follows a **Controller → Service → Repository** layering. Each layer only talks to the
layer directly below it, and every class receives its dependencies through its constructor
(dependency injection). All wiring happens in one place: `src/container.js` (the _composition root_).

```mermaid
flowchart TB
    Client(["HTTP client<br/>(Swagger UI, Postman, frontend)"])

    subgraph Express["Express application (src/app.js)"]
        direction TB
        MW["Middleware pipeline<br/>pino-http logging + request id → helmet → CORS → JSON parser (100 kb)<br/>→ rate limiter → authenticate (JWT) → authorize (role) → validate (Joi)"]
        R["Routes (src/routes)<br/>/api/v1/auth, users, properties, agents, clients, contracts, viewings, /health"]
        C["Controllers (src/controllers)<br/>HTTP ⇄ service calls, response shape { data, meta }"]
        S["Services (src/services)<br/>business rules, state machines, transactions"]
        REPO["Repositories (src/repositories)<br/>queries, filters, sorting, pagination"]
        EH["Global error handler<br/>AppError → { error: { code, message, details, requestId } }"]
    end

    subgraph PG["PostgreSQL (Neon) — Sequelize ORM"]
        T1[("users")]
        T2[("agents")]
        T3[("clients")]
        T4[("agent_clients")]
        T5[("contracts")]
    end

    subgraph MG["MongoDB (Atlas) — Mongoose ODM"]
        M1[("properties")]
        M2[("viewings")]
    end

    Client --> MW --> R --> C --> S --> REPO
    REPO --> PG
    REPO --> MG
    C -. errors .-> EH
    S -. errors .-> EH
    MW -. errors .-> EH
    EH --> Client
```

| Layer         | Folder              | Responsibility                                                         | Knows about                          |
| ------------- | ------------------- | ---------------------------------------------------------------------- | ------------------------------------ |
| Configuration | `src/config`        | Reads and validates environment variables (Joi), fails fast            | `process.env`                        |
| Routes        | `src/routes`        | URL + HTTP method → middleware chain → controller method               | controllers, middlewares, validators |
| Middlewares   | `src/middlewares`   | Cross-cutting concerns: auth, validation, security, errors             | utils                                |
| Controllers   | `src/controllers`   | Read `req.validated`, call a service, send JSON + status code          | services (injected)                  |
| Services      | `src/services`      | Business rules, status transitions, transactions, cross-database logic | repositories (injected)              |
| Repositories  | `src/repositories`  | Data access only: build `WHERE` / Mongo filters, sort, paginate        | Sequelize / Mongoose models          |
| Models        | `src/models`        | Table/collection definitions, associations, schema validation, indexes | ORM/ODM                              |
| Migrations    | `src/db/migrations` | Versioned PostgreSQL schema (Umzug)                                    | QueryInterface                       |

### Why this design

- **Testability** – services get repositories through the constructor, so unit tests replace them with
  `jest.fn()` mocks (no database needed). Integration tests build the _same_ container against
  throw-away databases.
- **Single responsibility** – controllers contain no business logic and repositories contain no business
  rules; for example the "one open contract per property" rule lives in `ContractService` (and is backed
  by a partial unique index in the database).
- **Reuse** – `CrudController` and `SequelizeRepository` hold the common CRUD code; resource classes only add
  what is specific to them.

## 2. Request lifecycle (example: `POST /api/v1/contracts`)

```mermaid
sequenceDiagram
    autonumber
    participant U as Admin
    participant MW as Middlewares
    participant CC as ContractController
    participant CS as ContractService
    participant PG as PostgreSQL
    participant MG as MongoDB

    U->>MW: POST /api/v1/contracts (Bearer JWT, JSON body)
    MW->>MW: authenticate → authorize('admin') → validate(body)
    MW->>CC: req.validated.body
    CC->>CS: create(data)
    CS->>MG: find property (must be available, listing type must match)
    CS->>PG: find client
    CS->>PG: BEGIN
    CS->>PG: SELECT agent ... FOR UPDATE (must be active)
    CS->>PG: check no open contract for the property
    CS->>PG: INSERT contract (commission = price × rate)
    CS->>PG: INSERT agent_clients link (if missing)
    CS->>MG: property.status = 'reserved'
    alt everything succeeded
        CS->>PG: COMMIT
        CC-->>U: 201 Created { data: contract + agent + client + property summary }
    else any step failed
        CS->>PG: ROLLBACK (and restore property status if it was already changed)
        CC-->>U: 4xx/5xx { error: { code, message, requestId } }
    end
```

PostgreSQL and MongoDB cannot share one ACID transaction. The service therefore updates MongoDB as the
**last step inside** the SQL transaction: if MongoDB fails, the SQL work is rolled back; if the SQL commit
fails after MongoDB was updated, a **compensating action** restores the previous property status.

## 3. Authentication and authorization

- `POST /auth/register` creates a user with role `user` (the role field is stripped from the input).
  Passwords are hashed with **bcrypt** (`bcryptjs`, cost 10); the hash never leaves the API (default
  scope + `toJSON`).
- `POST /auth/login` returns a **JWT** (HS256, `sub` = user id, `role`, `iss`, 1 h expiry). Wrong password
  and unknown e-mail give the same message, and a dummy hash comparison keeps the timing equal.
- `authenticate` verifies the `Authorization: Bearer <token>` header; `authorize(...roles)` checks the role.

| Resource                                                   | Public | Registered user | Administrator |
| ---------------------------------------------------------- | ------ | --------------- | ------------- |
| `/auth/register`, `/auth/login`                            | ✔      | ✔               | ✔             |
| `/auth/me`                                                 |        | ✔               | ✔             |
| `GET /properties`, `GET /agents`                           | ✔      | ✔               | ✔             |
| `POST/PATCH/DELETE /properties`, `/agents`                 |        |                 | ✔             |
| `GET /agents/:id/clients`                                  |        | ✔               | ✔             |
| `POST/DELETE /agents/:id/clients/:clientId`                |        |                 | ✔             |
| `/clients` – list, read, create, update                    |        | ✔               | ✔             |
| `DELETE /clients/:id`                                      |        |                 | ✔             |
| `GET /contracts`                                           |        | ✔               | ✔             |
| `POST/PATCH/DELETE /contracts`, sign/complete/cancel       |        |                 | ✔             |
| `/viewings` – list, read, create, update, status, feedback |        | ✔               | ✔             |
| `DELETE /viewings/:id`                                     |        |                 | ✔             |
| `/users`                                                   |        |                 | ✔             |

## 4. Cross-cutting concerns

| Concern           | Implementation                                                                                                                                                                                            |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Validation        | Joi schemas per endpoint (`src/validators`), `validate()` middleware; unknown fields are stripped; second layer: Sequelize/Mongoose validators and PostgreSQL `CHECK` constraints                         |
| Error handling    | Custom error classes (`src/utils/errors.js`) + one global handler; ORM errors are mapped to 400/409/422; 500 responses never contain internal details                                                     |
| Logging           | `pino` JSON logs to stdout, `pino-http` request logs with `X-Request-Id`, secrets redacted                                                                                                                |
| Security          | `helmet` headers, CORS whitelist, rate limiting (global + stricter for auth), 100 kb body limit, bcrypt, JWT with fixed algorithm, parameterised queries (ORM), regex escaping, `strictQuery` in Mongoose |
| Health            | `/health/live` (liveness), `/health` and `/health/ready` (PostgreSQL `SELECT 1` + MongoDB `ping`, 503 while shutting down)                                                                                |
| Graceful shutdown | `SIGTERM`/`SIGINT` → stop accepting connections → finish requests → close PostgreSQL pool and MongoDB → exit; forced exit after `SHUTDOWN_TIMEOUT_MS`                                                     |
| Configuration     | Environment variables only, validated at start-up (`src/config`)                                                                                                                                          |

### Dependency audit (`npm audit`)

The EPAM Autocode checker runs **Node.js 18**, so the project uses the newest library versions that still support
Node 18 (Mongoose 8 with MongoDB driver 6, Joi 17, Helmet 8, ESLint 9, Jest 29). Status of the reported advisories:

| Advisory                                                      | Where                   | Why it is acceptable here                                                                                                                                            |
| ------------------------------------------------------------- | ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GHSA-77w5-j825-v4qm (driver timeout can expose other replies) | `mongodb` < 6.22        | **Fixed**: the driver is forced to 6.22.0 with `overrides` in `package.json`                                                                                         |
| GHSA-qmhq-mh7j-xr7c (SRV validation)                          | `mongodb` driver 6.x    | Affects only `mongodb+srv://` addresses; production uses a standard multi-host `mongodb://` address. The fix exists only in driver 7.8+, which needs Node.js ≥ 20.19 |
| GHSA-c5cf-gf4q-92vj (OIDC environment confusion)              | `mongodb` driver 6.x    | Affects only OIDC authentication; the project authenticates with username/password (SCRAM)                                                                           |
| `uuid` buffer bounds check                                    | via `sequelize`         | Affects `uuid` v3/v5/v6 called with a buffer argument; Sequelize does not use that API                                                                               |
| `semver` ReDoS in range parsing                               | via `umzug` CLI tooling | Only reached by Umzug's command-line interface, which the project does not use                                                                                       |
| `glob`, Jest packages                                         | dev dependencies only   | Used only to run tests, never installed in production (`npm ci --omit=dev`)                                                                                          |

When the checker moves to Node.js 20+, upgrading to Mongoose 9 (MongoDB driver 7.9+) removes the driver advisories.

## 5. Twelve-Factor App checklist

| #    | Factor              | How it is applied                                                                                        |
| ---- | ------------------- | -------------------------------------------------------------------------------------------------------- |
| I    | Codebase            | One Git repository, deployed to many environments                                                        |
| II   | Dependencies        | Declared in `package.json`, locked by `package-lock.json`, installed with `npm ci`                       |
| III  | Config              | All settings in environment variables (`.env` only for local development, `.env.example` documents them) |
| IV   | Backing services    | PostgreSQL and MongoDB are attached resources addressed only by `DATABASE_URL` / `MONGODB_URI`           |
| V    | Build, release, run | Render: build (`npm ci && npm run db:migrate`) → release → run (`npm start`)                             |
| VI   | Processes           | Stateless process; sessions are JWTs, all data is in the databases                                       |
| VII  | Port binding        | The app exports HTTP itself on `PORT`                                                                    |
| VIII | Concurrency         | Scale by running more instances (no in-process state except the rate-limit counter)                      |
| IX   | Disposability       | Fast start-up, graceful shutdown on `SIGTERM`                                                            |
| X    | Dev/prod parity     | Same migrations everywhere; tests use real PostgreSQL (PGlite) and real MongoDB (memory server)          |
| XI   | Logs                | JSON event stream to stdout, collected by the platform                                                   |
| XII  | Admin processes     | Migrations and seed are one-off scripts: `npm run db:migrate`, `npm run db:seed`                         |
