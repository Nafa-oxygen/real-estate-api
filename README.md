# Real Estate Management System — REST API

Production-ready RESTful backend for a real estate agency, built with **Node.js, Express, PostgreSQL and
MongoDB**. It manages **properties, agents, clients, contracts and viewings**, with JWT authentication,
role-based authorization, transactions, structured logging, health checks and automated tests.

|              |                                                                                                                         |
| ------------ | ----------------------------------------------------------------------------------------------------------------------- |
| **Variant**  | Real Estate Management System (EPAM Node.js course project)                                                             |
| **Live API** | <https://real-estate-api-h5ry.onrender.com> (Render free plan: the first request after a pause can take up to a minute) |
| **API docs** | <https://real-estate-api-h5ry.onrender.com/api-docs> (Swagger UI), `/api-docs.json` (OpenAPI 3)                         |
| **Health**   | <https://real-estate-api-h5ry.onrender.com/health>, `/health/live`, `/health/ready`                                     |

## Contents

1. [Features](#features)
2. [Tech stack](#tech-stack)
3. [Getting started](#getting-started)
4. [Environment variables](#environment-variables)
5. [npm scripts](#npm-scripts)
6. [API overview](#api-overview)
7. [Testing](#testing)
8. [Project structure](#project-structure)
9. [Documentation](#documentation)

## Features

- **Full CRUD** for all five entities, plus filtering, sorting, pagination and search on every list endpoint
  (e.g. `GET /api/v1/properties?city=Tashkent&minPrice=50000&sort=-price&page=2&limit=5&q=balcony`).
- **Layered architecture**: routes → controllers → services → repositories, wired by a dependency-injection
  container (`src/container.js`).
- **Two databases** with a clear split (see [docs/database.md](docs/database.md)):
  - PostgreSQL (Sequelize ORM, migrations, transactions, FK/CHECK constraints, partial unique index):
    users, agents, clients, agent–client many-to-many, contracts;
  - MongoDB (Mongoose, schema validation, embedded documents, references, text/compound/2dsphere indexes):
    properties, viewings.
- **Business rules**, e.g. one open contract per property, contract type must match the listing, rent contracts
  need an end date, commission is calculated from the agent's rate, contract and viewing status machines,
  agents cannot be double-booked for viewings, budget range validation, price history on every price change.
- **Security**: bcrypt password hashing, JWT (HS256), roles `admin` and `user`, helmet, CORS, rate limiting,
  request validation with Joi, centralised error handling that never leaks internals.
- **Operations**: structured JSON logs (pino) with request ids, liveness/readiness endpoints, graceful shutdown,
  Twelve-Factor configuration, Dockerfile, Render blueprint.

## Tech stack

| Area                | Technology                                                                 |
| ------------------- | -------------------------------------------------------------------------- |
| Runtime / framework | Node.js ≥ 18.18, Express 5                                                 |
| PostgreSQL          | `pg`, **Sequelize** (ORM), **Umzug** (migrations)                          |
| MongoDB             | **Mongoose**                                                               |
| Auth                | `jsonwebtoken`, `bcryptjs`                                                 |
| Validation          | Joi                                                                        |
| Security            | helmet, cors, express-rate-limit                                           |
| Logging             | pino, pino-http (pino-pretty in development)                               |
| Docs                | OpenAPI 3 + swagger-ui-express                                             |
| Tests               | Jest, Supertest, PGlite (PostgreSQL in WebAssembly), mongodb-memory-server |
| Quality             | ESLint, Prettier                                                           |

## Getting started

### Prerequisites

- Node.js 18.18 or newer (`node -v`); tested on Node.js 18 and 22
- A PostgreSQL database and a MongoDB database — free cloud ones are enough
  ([Neon](https://neon.tech) + [MongoDB Atlas](https://www.mongodb.com/atlas)), see
  [docs/deployment.md](docs/deployment.md). Alternatively run both with `docker compose up`.

### Installation

```bash
git clone <repository-url>
cd <repository-folder>
npm install
cp .env.example .env            # Windows PowerShell: Copy-Item .env.example .env
```

Edit `.env` and set at least `DATABASE_URL`, `MONGODB_URI`, `JWT_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.

### Database setup

```bash
npm run db:migrate    # PostgreSQL tables (versioned migrations) + MongoDB indexes
npm run db:seed       # administrator from .env, demo user and demo data
```

Seeded accounts: the administrator from `ADMIN_EMAIL` / `ADMIN_PASSWORD`, and a regular user
`demo.user@realestate.uz` / `DemoUser123`.

### Run

```bash
npm run dev           # development, restarts on file changes
npm start             # production mode
```

Open <http://localhost:3000/api-docs>, call `POST /api/v1/auth/login`, click **Authorize** and paste the token.

### Quick check with curl

```bash
curl http://localhost:3000/health
curl "http://localhost:3000/api/v1/properties?listingType=rent&sort=price"
curl -X POST http://localhost:3000/api/v1/auth/login -H "Content-Type: application/json" \
     -d '{"email":"admin@realestate.uz","password":"Admin12345"}'
```

## Environment variables

| Variable                                      | Required  | Default       | Description                                                   |
| --------------------------------------------- | --------- | ------------- | ------------------------------------------------------------- |
| `NODE_ENV`                                    |           | `development` | `development`, `production` or `test`                         |
| `PORT`                                        |           | `3000`        | HTTP port                                                     |
| `TRUST_PROXY`                                 |           | `0`           | Number of reverse proxies in front of the app (`1` on Render) |
| `DATABASE_URL`                                | ✔         |               | PostgreSQL connection string                                  |
| `DATABASE_SSL`                                |           | `false`       | Force SSL (enabled automatically for `sslmode=require` URLs)  |
| `DB_POOL_MAX`                                 |           | `10`          | Max PostgreSQL connections                                    |
| `DB_LOG_SQL`                                  |           | `false`       | Log SQL queries at debug level                                |
| `MONGODB_URI`                                 | ✔         |               | MongoDB connection string                                     |
| `JWT_SECRET`                                  | ✔         |               | Secret for signing JWTs, at least 32 characters               |
| `JWT_EXPIRES_IN`                              |           | `1h`          | Token lifetime                                                |
| `BCRYPT_SALT_ROUNDS`                          |           | `10`          | bcrypt cost factor                                            |
| `CORS_ORIGIN`                                 |           | `*`           | `*` or a comma-separated list of allowed origins              |
| `RATE_LIMIT_WINDOW_MS`                        |           | `900000`      | Rate-limit window (15 min)                                    |
| `RATE_LIMIT_MAX`                              |           | `300`         | Requests per window per IP for `/api/v1`                      |
| `AUTH_RATE_LIMIT_MAX`                         |           | `20`          | Requests per window per IP for login/register                 |
| `LOG_LEVEL`                                   |           | `info`        | pino log level                                                |
| `LOG_PRETTY`                                  |           | `false`       | Human-readable logs (development only)                        |
| `SHUTDOWN_TIMEOUT_MS`                         |           | `10000`       | Forced exit if graceful shutdown takes longer                 |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | seed only |               | Administrator created by `npm run db:seed`                    |

The configuration is validated at start-up; the app refuses to start with a clear message if a required
variable is missing or invalid.

## npm scripts

| Script                            | Description                                                  |
| --------------------------------- | ------------------------------------------------------------ |
| `npm start`                       | Start the server                                             |
| `npm run dev`                     | Start with automatic restart (`node --watch`)                |
| `npm run db:migrate`              | Apply pending PostgreSQL migrations and sync MongoDB indexes |
| `npm run db:migrate:undo`         | Revert the last PostgreSQL migration                         |
| `npm run db:migrate:status`       | Show executed and pending migrations                         |
| `npm run db:seed`                 | Create the administrator, a demo user and demo data          |
| `npm test`                        | Run all unit and integration tests                           |
| `npm run test:unit`               | Unit tests only (no databases)                               |
| `npm run test:integration`        | Integration tests only                                       |
| `npm run test:coverage`           | All tests + coverage report (fails below 70 %)               |
| `npm run lint`                    | ESLint                                                       |
| `npm run format` / `format:check` | Prettier                                                     |

## API overview

Base URL: `/api/v1`. Full reference with request/response schemas: **Swagger UI at `/api-docs`**.

| Method              | Endpoint                                        | Access      | Description                                              |
| ------------------- | ----------------------------------------------- | ----------- | -------------------------------------------------------- |
| POST                | `/auth/register`                                | public      | Register (role `user`)                                   |
| POST                | `/auth/login`                                   | public      | Log in, get a JWT                                        |
| GET                 | `/auth/me`                                      | user, admin | Current profile                                          |
| GET                 | `/users`                                        | admin       | List users                                               |
| PATCH               | `/users/:id/role`                               | admin       | Change a user's role                                     |
| GET                 | `/properties`                                   | public      | List/filter/sort/search properties                       |
| GET                 | `/properties/:id`                               | public      | Get a property                                           |
| POST                | `/properties`                                   | admin       | Create                                                   |
| PATCH               | `/properties/:id`                               | admin       | Update (price changes go to `priceHistory`)              |
| DELETE              | `/properties/:id`                               | admin       | Delete (with its viewings; not while a contract is open) |
| GET                 | `/agents`, `/agents/:id`                        | public      | List / get agents                                        |
| POST, PATCH, DELETE | `/agents`, `/agents/:id`                        | admin       | Manage agents                                            |
| GET                 | `/agents/:id/clients`                           | user, admin | Clients of an agent (many-to-many)                       |
| POST, DELETE        | `/agents/:id/clients/:clientId`                 | admin       | Assign / unassign a client                               |
| GET, POST           | `/clients`                                      | user, admin | List / create clients                                    |
| GET, PATCH          | `/clients/:id`                                  | user, admin | Get (with agents) / update                               |
| DELETE              | `/clients/:id`                                  | admin       | Delete (not if the client has contracts)                 |
| GET                 | `/contracts`, `/contracts/:id`                  | user, admin | List / get (with agent, client, property summary)        |
| POST                | `/contracts`                                    | admin       | Create a draft (transaction)                             |
| PATCH, DELETE       | `/contracts/:id`                                | admin       | Edit / delete a draft                                    |
| POST                | `/contracts/:id/sign` \| `complete` \| `cancel` | admin       | Status transitions                                       |
| GET, POST           | `/viewings`                                     | user, admin | List / schedule viewings                                 |
| GET, PATCH          | `/viewings/:id`                                 | user, admin | Get / reschedule                                         |
| PATCH               | `/viewings/:id/status`                          | user, admin | completed / cancelled / no_show                          |
| PUT                 | `/viewings/:id/feedback`                        | user, admin | Feedback for a completed viewing                         |
| DELETE              | `/viewings/:id`                                 | admin       | Delete                                                   |

**Response format**

```json
{ "data": [ ... ], "meta": { "page": 1, "limit": 10, "total": 42, "totalPages": 5 } }
{ "data": { ... } }
{ "error": { "code": "VALIDATION_ERROR", "message": "Request validation failed",
             "details": [{ "location": "body", "field": "price", "message": "price must be a positive number" }],
             "requestId": "5d0c…" } }
```

Status codes: `200` OK, `201` Created (+ `Location`), `204` No Content, `400` validation error, `401`
unauthenticated, `403` forbidden, `404` not found, `409` conflict, `413` body too large, `422` business rule
violated, `429` too many requests, `500` internal error, `503` not ready.

## Testing

```bash
npm test                 # all tests
npm run test:coverage    # with coverage report in coverage/ (open coverage/index.html)
```

- **Unit tests** (`tests/unit`) test services, middlewares and utilities in isolation with mocked repositories.
- **Integration tests** (`tests/integration`) send real HTTP requests (Supertest) through the whole stack to
  real databases that start automatically:
  - PostgreSQL — **PGlite** (PostgreSQL compiled to WebAssembly, served over a local socket);
  - MongoDB — **mongodb-memory-server** (downloads a `mongod` binary once, ~100 MB, then caches it).

  No database installation is needed. To use your own servers instead, set `TEST_DATABASE_URL` and/or
  `TEST_MONGODB_URI` (the databases will be cleaned by the tests).

- Both successful and failing scenarios are covered: validation errors, 401/403, 404, conflicts, business
  rules, transaction rollback, rate limiting, health checks.
- Jest enforces a **coverage threshold of 70 %** (statements, branches, functions, lines).

## Project structure

```text
.
├── src/
│   ├── app.js                 # Express app: middleware pipeline, routes, error handling
│   ├── server.js              # Entry point: config → DB connections → HTTP server → graceful shutdown
│   ├── container.js           # Dependency injection (composition root)
│   ├── config/                # Environment configuration + validation
│   ├── db/                    # Sequelize/Mongoose connections, Umzug migrator, migrations/
│   ├── models/postgres/       # Sequelize models and associations
│   ├── models/mongo/          # Mongoose schemas (Property, Viewing)
│   ├── repositories/          # Data access layer
│   ├── services/              # Business logic layer
│   ├── controllers/           # Presentation layer
│   ├── routes/                # Express routers (one per resource)
│   ├── middlewares/           # auth, validate, security, errorHandler
│   ├── validators/            # Joi request schemas
│   ├── utils/                 # errors, logger, query helpers, security, graceful shutdown
│   └── docs/openapi.yaml      # API documentation (served at /api-docs)
├── scripts/                   # migrate.js, seed.js (one-off admin processes)
├── tests/
│   ├── unit/                  # Isolated tests with mocks
│   ├── integration/           # HTTP tests against real databases
│   ├── helpers/               # Test context and data factories
│   └── setup/                 # Start/stop test databases
├── docs/                      # Architecture, database design, deployment, AI usage
├── Dockerfile, docker-compose.yml, render.yaml
├── .env.example
└── package.json
```

## Documentation

| Document                                     | Contents                                                                                |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| [docs/architecture.md](docs/architecture.md) | Architecture diagram, layers, request lifecycle, access matrix, Twelve-Factor checklist |
| [docs/database.md](docs/database.md)         | ER diagram, MongoDB vs PostgreSQL justification per entity, indexes, transactions       |
| [docs/deployment.md](docs/deployment.md)     | Neon, MongoDB Atlas and Render step by step; Docker                                     |
| [docs/ai-usage.md](docs/ai-usage.md)         | AI tools used, AI-assisted code, verification                                           |
| `/api-docs`                                  | Interactive API documentation (OpenAPI 3)                                               |
