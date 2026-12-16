# TypeScript / Emmett / UmaDB Event-Sourced Service

An event-sourced backend scaffolded by [`@eventmodelers/cli`](https://www.npmjs.com/package/@eventmodelers/cli).
It uses [Emmett](https://event-driven-io.github.io/emmett/) on [UmaDB](https://umadb.io) for the event store
(via the [`@umadb/emmett`](https://www.npmjs.com/package/@umadb/emmett) adapter and the
[`umadb`](https://umadb.io/clients/typescript.html) TypeScript client), Postgres for read models, Express for
the HTTP layer and Flyway for schema migrations.

Features are built as **vertical slices** under `src/slices/`, generated from the slices on your
Eventmodelers board by the agent in `.build-kit/`.

Events live in UmaDB only. Postgres holds the **read models** (one table per state-view slice), filled by
projections that consume the UmaDB event stream.

## Prerequisites

- Node.js 20.18 or later (22+ recommended)
- Docker and Docker Compose (UmaDB and Postgres)
- Flyway CLI on your `PATH` (for `npm run flyway:migrate` and the projection tests)
- [Claude Code](https://claude.com/claude-code) if you want to run the build agent

## Getting started

1. Install dependencies and start UmaDB and Postgres:

   ```bash
   npm install
   docker compose up -d
   ```

   (The UmaDB server is also available without Docker: `npm run umadb`.)

2. Create your `.env`:

   ```bash
   cp .env.example .env
   ```

   Or run `./setup-env.sh` to be prompted for the values.

3. Apply migrations (`migrations/` is empty until the first state-view slice adds a `V1__*.sql`):

   ```bash
   npm run flyway:migrate
   ```

4. Run the server:

   ```bash
   npm run dev
   ```

The API is on http://localhost:3000, with Swagger UI at http://localhost:3000/api-docs and the raw
OpenAPI document at http://localhost:3000/swagger.json.

## How it fits together

| Concern | Where |
|---|---|
| Event store (Emmett `EventStore` on UmaDB) | `src/common/loadEventstore.ts` |
| Postgres access (Knex) | `src/common/db.ts` |
| Emmett `projection()` typed for UmaDB + Postgres | `src/common/readModel.ts` |
| Projection registry + runner (one entry per state-view slice) | `src/common/projections.ts` |
| Dead-letter records for failed processors | `src/common/processorDlq.ts` (stream `processor-dlq-<processorId>`) |
| Slice routes / automation processors | auto-loaded from `src/slices/**/routes.ts` / `processor.ts` |

- **Command slices** use Emmett's `CommandHandler` against the store. Emmett stream names are stored as UmaDB
  tags (`stream:<name>`), stream versions are UmaDB sequence positions.
- **State-view slices** are Emmett projections (`projection()` from `@event-driven-io/emmett`): one UmaDB consumer per
  projection applies each batch of events to a Postgres table and stores the last event's position in
  `projection_checkpoints` **in the same transaction**, so a restart resumes exactly where it stopped. To rebuild
  read models from the full history, start once with `REBUILD_PROJECTIONS=<ProjectionName>` (or `all`): it runs the
  projection's `truncate`, clears its checkpoint and replays.
- **Automation slices** run an UmaDB consumer with a projector; its checkpoint is stored in UmaDB itself
  (`TrackingInfo`). Delivery is at-least-once.
- **No authentication in this kit.** Routes are open; authentication is not part of the build kit (put it in front of
  the service, e.g. at a gateway).
- The project is ESM and runs from TypeScript source with `tsx` — there is no `dist/`. `npm run build` type-checks.

## Environment

| Variable | Default | |
|---|---|---|
| `UMADB_URL` | `http://localhost:50051` | UmaDB gRPC endpoint (`https://` enables TLS) |
| `UMADB_API_KEY` | – | Only if the server requires one |
| `DATABASE_URL` | – | Postgres connection string for the read models |
| `FLYWAY_URL` / `FLYWAY_USER` / `FLYWAY_PASSWORD` | – | Used by `npm run flyway:migrate` |
| `REBUILD_PROJECTIONS` | – | One-off: comma-separated projection names (or `all`) to truncate and replay |
| `PORT` | `3000` | HTTP port |

## Scripts

| Script | What it does |
|---|---|
| `npm run dev` | Start the server locally with `.env` loaded |
| `npm run build` | Type-check (`tsc --noEmit`) |
| `npm start` | Start in production mode |
| `npm test` | Run `src/**/*.test.ts` via `tsx --test` (projection tests use Testcontainers Postgres + Flyway, so Docker must be running) |
| `npm run flyway:migrate` | Apply pending migrations from `migrations/` |
| `npm run umadb` | Run a local UmaDB server from the npm package |

## Learn more

- [Eventmodelers](https://eventmodelers.ai)
- [Emmett documentation](https://event-driven-io.github.io/emmett/)
- [UmaDB](https://umadb.io) · [TypeScript client](https://umadb.io/clients/typescript.html)
