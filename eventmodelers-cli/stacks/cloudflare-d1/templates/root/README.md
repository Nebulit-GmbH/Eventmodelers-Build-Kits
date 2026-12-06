# Cloudflare Workers + D1 Event-Sourced Service

An event-sourced backend scaffolded by [`@eventmodelers/cli`](https://www.npmjs.com/package/@eventmodelers/cli).
It runs as a [Cloudflare Worker](https://developers.cloudflare.com/workers/): [Emmett](https://event-driven-io.github.io/emmett/)
stores the events in [Cloudflare D1](https://developers.cloudflare.com/d1/),
[Pongo](https://github.com/event-driven-io/Pongo) read models live in the same D1 database, and
[Hono](https://hono.dev/) routes the HTTP requests.

Features are built as **vertical slices** under `src/slices/`, generated from the slices on your
Eventmodelers board by the agent in `.build-kit/`.

## Prerequisites

- Node.js 24 (see `.nvmrc`)
- [pnpm](https://pnpm.io/) (recommended) or npm
- [Claude Code](https://claude.com/claude-code) if you want to run the build agent

No Docker and no Cloudflare account are needed to run locally.

## Run locally

1. Create the local secrets file:

   ```bash
   cp .dev.vars.example .dev.vars
   ```

2. Install the dependencies:

   ```bash
   pnpm install
   ```

   `pnpm-workspace.yaml` sets `minimumReleaseAge: 4320`, so pnpm only installs package versions published at
   least 3 days ago. A compromised release that is caught and removed in its first days never reaches this project.
   Installing also generates the Worker types (`worker-configuration.d.ts`) and the OpenAPI document
   (`src/common/openapi.json`).

3. Start the Worker:

   ```bash
   pnpm dev
   ```

Wrangler serves the API at http://localhost:8787 against a local D1 database in `.wrangler/state`, so you can develop
without logging in to Cloudflare. Outside production the schema is created on the first request. Swagger UI is at
http://localhost:8787/api-docs and the OpenAPI document at http://localhost:8787/swagger.json.

### Automations

Automation slices react to events with a reactor (`src/slices/**/processor.ts`). A Worker cannot keep a polling loop
running, so the reactors run every minute from the Cron Trigger in `wrangler.jsonc`. To run them now:

```bash
curl -X POST http://localhost:8787/_system/processors \
  --header 'Authorization: Bearer local-migration-token'
```

`pnpm dev` also starts Wrangler with `--test-scheduled`, so `curl http://localhost:8787/cdn-cgi/handler/scheduled`
fires the Cron Trigger by hand.

## Scripts

| Script | What it does |
|---|---|
| `pnpm dev` | Start the Worker locally on a local D1 database |
| `pnpm test` | Run the tests (`src/**/*.test.ts`) with Vitest inside the Workers runtime |
| `pnpm build:ts` | Regenerate the Worker types and the OpenAPI document, then type-check |
| `pnpm build` | `build:ts`, then bundle the Worker with a Wrangler dry run (no deploy) |
| `pnpm deploy` | Deploy to Cloudflare and migrate the production schema |
| `pnpm run:checks` | Run the slice commit-scope checks against the uncommitted changes |

## How it fits together

| File | Role |
|---|---|
| `src/index.ts` | Worker entry point: Hono app (CORS, system routes, slice routes) and the Cron Trigger handler |
| `src/common/eventStore.ts` | Emmett event store on D1; slices register their read model projections here |
| `src/common/pongo.ts` | Pongo client that slices use to query their read models |
| `src/common/slices.ts` | Every slice's routes and processors, registered by the build agent |
| `src/common/processors.ts` | Runs every automation processor until it has caught up |
| `src/common/systemApi.ts` | `POST /_system/migrations`, `POST /_system/processors`, `/swagger.json`, `/api-docs` |
| `scripts/openapi.ts` | Builds the OpenAPI document from the `@openapi` blocks in `src/slices/**/routes.ts` |
| `scripts/deploy.ts` | Deploys, rotates `MIGRATION_TOKEN` and migrates the schema |

The event store owns the whole schema: its event tables, its migration ledger and every read model collection. There
are no SQL migration files. Inline projections update the read models in the same D1 transaction that appends the
events, so reads never lag behind writes.

`CORS_ORIGINS` (comma-separated, set in `wrangler.jsonc` `vars` or `.dev.vars`) lists the origins a browser front end
may call the API from; it defaults to `http://localhost:3000,http://localhost:3001`.

## Deploy to Cloudflare

```bash
pnpm exec wrangler login
pnpm deploy
```

`wrangler deploy` creates the D1 database on the first deploy (the `DB` binding in `wrangler.jsonc` has no
`database_id`) and reuses it afterwards. The script then stores a fresh random `MIGRATION_TOKEN` with
`wrangler secret put` and calls `POST /_system/migrations` to create or update the schema. Production never changes
the schema from an ordinary request.

The deployed API has no authentication. Use a development account and synthetic data only, or add authentication
before exposing real data.

## Learn more

- [Eventmodelers](https://eventmodelers.ai)
- [Emmett documentation](https://event-driven-io.github.io/emmett/)
- [Cloudflare D1](https://developers.cloudflare.com/d1/)
- [Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/)
