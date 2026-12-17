# AI usage declaration

The course allows AI-assisted development if it is documented. This file lists the tools, what they were
used for and how the generated code was checked.

> **Before you submit:** read this file and adjust it so it describes exactly what _you_ did
> (for example, add the tools you used yourself and the changes you made).

## Tools used

| Tool                              | Used for                                                                                                                                                                    |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Claude** (Anthropic, claude.ai) | Design discussion (which data goes to PostgreSQL vs MongoDB), project scaffolding, code generation for all layers, tests, OpenAPI specification, documentation and diagrams |
| **ChatGPT** (OpenAI)              | Earlier course work (midterm) and planning of the workflow                                                                                                                  |

## AI-assisted parts of the code

| Area                                        | Files                                                                           | Level of AI assistance                            |
| ------------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------- |
| Architecture and DI container               | `src/app.js`, `src/container.js`, `src/server.js`                               | generated, then reviewed                          |
| Models and migrations                       | `src/models/**`, `src/db/**`                                                    | generated, then reviewed against the ER diagram   |
| Repositories, services, controllers, routes | `src/repositories/**`, `src/services/**`, `src/controllers/**`, `src/routes/**` | generated, business rules specified by the author |
| Validation, security, error handling        | `src/validators/**`, `src/middlewares/**`, `src/utils/**`                       | generated, then reviewed                          |
| Tests                                       | `tests/**`                                                                      | generated; every test was run                     |
| Documentation                               | `README.md`, `docs/**`, `src/docs/openapi.yaml`                                 | generated, then edited                            |

## How the generated code was verified and modified

1. **Automated tests.** `npm test` runs unit tests (services, middlewares, utilities with mocked dependencies)
   and integration tests (full HTTP requests against real PostgreSQL and MongoDB instances).
   `npm run test:coverage` enforces a minimum of 70 % for statements, branches, functions and lines.
2. **Database behaviour was tested, not assumed.** Integration tests check transaction rollback (a simulated
   MongoDB failure leaves no contract and no agent–client link), the partial unique index, `CHECK` constraints,
   `ON DELETE CASCADE`/`RESTRICT`, the text index search and the populated references.
3. **Library choices were checked by experiment.** An in-memory PostgreSQL emulator (`pg-mem`) was tried
   first for the tests; experiments showed it does not roll back multi-statement transactions and does not
   support enum types, so it was replaced with PGlite (real PostgreSQL compiled to WebAssembly).
4. **Problems found by running the tests and fixed.** Under Jest the MongoDB driver could not load the
   `os` module through a dynamic `import()`, sent an empty handshake and the server rejected the connection
   ("Missing required sub-document 'driver'"). The cause was found by inspecting the driver's client metadata;
   the fix passes `os` explicitly (`runtimeAdapters` in `src/db/mongo.js`).
5. **End-to-end run.** `npm run db:migrate`, `npm run db:seed` (twice, to check it is idempotent) and
   `npm start` were run against real PostgreSQL and MongoDB servers; health, filters, search, login, contracts
   and the graceful shutdown on `SIGTERM` were checked with `curl` and the logs.
6. **Static checks.** ESLint (`npm run lint`) and Prettier (`npm run format:check`) pass.
7. **OpenAPI.** The specification was validated with `@apidevtools/swagger-parser`, and a script confirmed
   that every Express route is documented (41 of 41).
8. **Review.** Security-relevant parts were reviewed by hand: password hashing, the role field being stripped
   from registration, the identical message for wrong e-mail/password, no stack traces in responses, secrets
   redacted from logs, `.env` excluded from Git.

## Limitations

AI output can be wrong; every part listed above was run and tested before submission. The author is
responsible for the final code and can explain each design decision during the defence.
