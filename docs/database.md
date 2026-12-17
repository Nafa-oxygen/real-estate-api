# Database design

The system uses **two databases**, each for the data it suits best (polyglot persistence).

## 1. Which entity lives where, and why

| Entity                               | Database   | Justification                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Users**                            | PostgreSQL | Fixed structure, unique e-mail, role enum; authentication data needs strong consistency.                                                                                                                                                                                                                                                                                                                                 |
| **Agents**                           | PostgreSQL | Referenced by contracts with foreign keys (`ON DELETE RESTRICT`), unique e-mail and licence number, numeric commission with a `CHECK` constraint, `dealsClosed` counter updated inside transactions.                                                                                                                                                                                                                     |
| **Clients**                          | PostgreSQL | Personal data with a strict schema and unique e-mail; budget range enforced by a `CHECK` constraint; many-to-many relation with agents is naturally relational.                                                                                                                                                                                                                                                          |
| **Agent ↔ Client** (`agent_clients`) | PostgreSQL | A classic junction table with a composite primary key and `ON DELETE CASCADE`.                                                                                                                                                                                                                                                                                                                                           |
| **Contracts**                        | PostgreSQL | Financial and legal records: they need **ACID transactions**, foreign keys to agents and clients, `CHECK` constraints (price > 0, dates) and a partial unique index (one open contract per property).                                                                                                                                                                                                                    |
| **Properties**                       | MongoDB    | Listings are **heterogeneous**: an apartment has floor and rooms, land has zoning and utilities, a commercial unit has other attributes (`attributes` field). They contain nested data (address, GeoJSON location, images, amenities, price history) that is always read together with the listing — a natural document. The catalogue is read-heavy and needs **full-text search** (text index) and flexible filtering. |
| **Viewings**                         | MongoDB    | Appointment/activity records that are written often and read per property or per agent. Feedback is an optional embedded sub-document that is added later and may evolve. They reference properties with a native ObjectId (`populate`).                                                                                                                                                                                 |

**Cross-database references.** `contracts.property_id` stores a MongoDB ObjectId (24-char string);
`properties.listingAgentId`, `viewings.agentId` and `viewings.clientId` store PostgreSQL ids. A database
cannot enforce these references, so the **service layer checks them** (e.g. a contract or viewing can only be
created for an existing property, agent and client).

## 2. ER diagram

```mermaid
erDiagram
    USERS {
        int id PK
        varchar name
        varchar email UK
        varchar password_hash
        enum role "admin | user"
        timestamptz created_at
        timestamptz updated_at
    }
    AGENTS {
        int id PK
        varchar first_name
        varchar last_name
        varchar email UK
        varchar phone
        varchar license_number UK
        decimal commission_rate "CHECK 0..10"
        int deals_closed "CHECK >= 0"
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
    }
    CLIENTS {
        int id PK
        varchar first_name
        varchar last_name
        varchar email UK
        varchar phone
        enum type "buyer | seller | tenant | landlord"
        decimal budget_min
        decimal budget_max "CHECK >= budget_min"
        timestamptz created_at
        timestamptz updated_at
    }
    AGENT_CLIENTS {
        int agent_id PK, FK
        int client_id PK, FK
        timestamptz assigned_at
    }
    CONTRACTS {
        int id PK
        varchar property_id "MongoDB ObjectId"
        int agent_id FK
        int client_id FK
        enum type "sale | rent"
        enum status "draft | active | completed | cancelled"
        decimal price "CHECK > 0"
        decimal commission_amount
        date start_date
        date end_date "CHECK > start_date"
        timestamptz signed_at
        text notes
    }
    PROPERTIES {
        ObjectId _id PK
        string title
        string propertyType "apartment | house | commercial | land"
        string listingType "sale | rent"
        string status "available | reserved | sold | rented"
        number price
        number area
        number rooms
        object address "embedded"
        object location "embedded GeoJSON Point"
        array images "embedded"
        array priceHistory "embedded"
        object attributes "flexible"
        int listingAgentId "-> agents.id"
    }
    VIEWINGS {
        ObjectId _id PK
        ObjectId property FK "ref Property"
        int clientId "-> clients.id"
        int agentId "-> agents.id"
        date scheduledAt
        int durationMinutes
        string status "scheduled | completed | cancelled | no_show"
        object feedback "embedded"
    }

    AGENTS ||--o{ CONTRACTS : "manages (many-to-one)"
    CLIENTS ||--o{ CONTRACTS : "signs (many-to-one)"
    AGENTS ||--o{ AGENT_CLIENTS : ""
    CLIENTS ||--o{ AGENT_CLIENTS : "many-to-many"
    PROPERTIES ||--o{ CONTRACTS : "property_id (cross-DB)"
    PROPERTIES ||--o{ VIEWINGS : "ref (MongoDB)"
    AGENTS ||--o{ PROPERTIES : "listingAgentId (cross-DB)"
    AGENTS ||--o{ VIEWINGS : "agentId (cross-DB)"
    CLIENTS ||--o{ VIEWINGS : "clientId (cross-DB)"
```

### Relationships required by the assignment

- **Many-to-one:** `contracts → agents` and `contracts → clients` (foreign keys, `ON DELETE RESTRICT`).
  Also `viewings → properties` inside MongoDB (ObjectId reference).
- **Many-to-many:** `agents ↔ clients` through `agent_clients` (Sequelize `belongsToMany`). The link is created
  explicitly (`POST /agents/:id/clients/:clientId`) and automatically when a contract is created.

## 3. PostgreSQL

- **Normalised schema (3NF):** each fact is stored once; the many-to-many relation has its own table; the
  contract stores only foreign keys, not copies of agent or client data. `commission_amount` is stored on
  purpose: it is the amount agreed at signing time and must not change if the agent's rate changes later.
- **ORM:** Sequelize models in `src/models/postgres/index.js`; repositories use `findAndCountAll`, `include`
  (joins), `Op.iLike` search, `increment`, row locks.
- **Migrations:** versioned with Umzug (`src/db/migrations`), history in table `schema_migrations`.
- **Transactions** (`ContractService`):
  - _create contract_ — lock agent row (`SELECT … FOR UPDATE`), check open contracts, insert contract, insert
    agent–client link, update property status in MongoDB; any failure → `ROLLBACK`;
  - _sign_ — lock contract row, change status, `deals_closed + 1`;
  - _cancel_ (active) — change status, `deals_closed − 1`;
  - _delete draft_ — delete contract and release the property.
- **Indexes:**

| Index                                                                         | Purpose                                                                            |
| ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `users.email` UNIQUE, `idx_users_role`                                        | login lookup, admin filter                                                         |
| `agents.email` / `agents.license_number` UNIQUE                               | uniqueness rules                                                                   |
| `idx_agents_name (last_name, first_name)`, `idx_agents_is_active`             | sorting and filtering                                                              |
| `clients.email` UNIQUE, `idx_clients_type`, `idx_clients_name`                | uniqueness, filters, sorting                                                       |
| `agent_clients` PK `(agent_id, client_id)`, `idx_agent_clients_client`        | both directions of the M:N                                                         |
| `idx_contracts_agent`, `idx_contracts_client`                                 | FK lookups, "has contracts?" checks                                                |
| `idx_contracts_status_start (status, start_date)`                             | list filters                                                                       |
| `uq_contracts_open_property (property_id) WHERE status IN ('draft','active')` | **partial unique index**: one open contract per property, enforced by the database |

- **CHECK constraints:** commission 0–10, deals ≥ 0, budget range, price > 0, `end_date > start_date`.

## 4. MongoDB

- **Schema validation** (Mongoose): required fields, enums, min/max, regex for image URLs, custom validator
  for coordinates, max 20 images, and a document-level rule: status `sold` only for sale listings, `rented`
  only for rentals.
- **Embedding vs. referencing:**
  - embedded — `address`, `location`, `images`, `priceHistory` (in properties) and `feedback` (in viewings):
    they belong to one parent, are small and always read with it;
  - referenced — `viewings.property` (ObjectId + `populate`), because a property has many viewings that grow
    without limit and are queried on their own.
- **CRUD:** `create`, `find` + `countDocuments` (pagination), `findById`, `save` (runs validators and keeps the
  price history), `findByIdAndUpdate`, `deleteOne`, `deleteMany` (cascade viewings when a property is deleted).
- **Indexes:**

| Collection | Index                                                                          | Purpose                                       |
| ---------- | ------------------------------------------------------------------------------ | --------------------------------------------- |
| properties | text `title (w10), address.city (w5), address.district (w3), description (w1)` | `q=` full-text search                         |
| properties | `{ status, listingType, price }`                                               | the most common catalogue filter + price sort |
| properties | `{ address.city, propertyType }`                                               | city/type filters                             |
| properties | `{ listingAgentId }`                                                           | properties of an agent                        |
| properties | `{ location: 2dsphere }`                                                       | ready for geo queries ("near me")             |
| viewings   | `{ agentId, status, scheduledAt }`                                             | double-booking check and agent calendar       |
| viewings   | `{ property, scheduledAt: -1 }`                                                | viewings of a property                        |
| viewings   | `{ clientId, scheduledAt: -1 }`                                                | viewings of a client                          |
