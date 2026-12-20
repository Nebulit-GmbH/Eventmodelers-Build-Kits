---
name: build-state-view
description: Implements an emmett state-view slice (Postgres projection fed from UmaDB, migration, tests, route) from a slice.json definition
---

# Build State View Slice

> Before doing anything else, read the slice definition from `.slices/{Context}/{slicename}/slice.json`. This file is the **source of truth** for all fields, events, and read model shape. Never invent fields not defined there.

---

## What a State View Slice is

A state-view slice is a **read model projection**. It listens to events from the UmaDB event store and materializes them into a queryable PostgreSQL table. It does not emit events or process commands.

---

## Step 1 — Read the slice.json

From the slice definition, extract:
- **sliceName** — the projection name
- **context** — bounded context
- **events[]** — events this projection handles (its `canHandle` list)
- **readModel / fields** — the columns of the output table
- **businessRules** (optional) — the slice's general business rules (markdown). They are general context only: the GWT `specifications[]` are the concrete, stronger source, so derive behaviour and tests from them. Read the rules first to understand the intent; where a scenario contradicts a rule, follow the scenario and flag the gap (a code comment, or a `learn` entry if it is reusable) instead of silently resolving it. A rule that no scenario illustrates is a gap too: note it, don't invent behaviour.
- **storylines[]** (optional) — present only when the board author built an explicit walkthrough for this flow; most slices have none. See "Storyline-derived tests" under Step 5.
> **Slice documentation**: the slice's own `description` (slice.json, top level — markdown with the general rules and information about the slice) states what the slice covers and which rules apply. Read it before building; its rules, defaults and constraints are requirements like the specifications (never override them, never invent beyond them), and an `## Implementation Guidelines` section in it is to be followed. Absent when the slice has none.

> **Chapter info**: if `chapters.json` exists in the context folder (next to `index.json`, the parent of the slice's folder), read it too. Take the entry whose `id` equals the slice's `chapterId`: its `description` (markdown on what the chapter covers) and, for the lane the slice's elements sit in (match their `lane` / `aggregate` to a lane `label`), that lane's `description`. They carry the same weight as the slice documentation — rules, defaults and constraints are requirements, an `## Implementation Guidelines` section is to be followed — and where they conflict with the slice's own `description`, the slice wins. Skip silently when the file, the entry or the descriptions are absent.
> **Comments & description**: Each element (commands, events, readmodels, processors, screens, tables) carries a `comments: string[]` array (board comments on that node) and a `description` field. The slice itself also has `comments: string[]`. Use these as implementation hints — pass them as code comments, documentation, or validation logic where they add value. When done, resolve each used comment: `POST <BASE_URL>/api/org/<ORG_ID>/boards/<BOARD_ID>/nodes/<nodeId>/comments/<commentId>/resolve` (get comment IDs first via GET on the same path without the last two segments).


---

## Step 2 — Create the migration

File: `migrations/V{N}__{tablename}.sql`

Choose the next available version number by checking existing migration files. Migrations are append-only — never edit an existing one (the `append-only-migrations` check rejects it); a change is a new `V{N+1}`.

```sql
CREATE TABLE IF NOT EXISTS "public"."{tablename}"
(
    id          TEXT PRIMARY KEY,
    -- other columns from read model fields in slice.json
    -- use snake_case for all column names
    created_at  TIMESTAMP DEFAULT NOW()
);
```

**Column type guide** — field `type` values are the canonical set from the [event-modeling-spec schema](https://github.com/dilgerma/event-modeling-spec/blob/main/eventmodeling.schema.json):

| Field type | SQL type |
|-----------|---------|
| `String` | `TEXT` |
| `UUID` | `TEXT` |
| `Int` | `INTEGER` |
| `Long` | `BIGINT` |
| `Double` | `DOUBLE PRECISION` |
| `Decimal` | `NUMERIC` |
| `Boolean` | `BOOLEAN` |
| `Date` | `DATE` |
| `DateTime` | `TIMESTAMP` |
| `Custom` | `JSONB` |

Nullable columns (`optional: true` on the field): allow `NULL` instead of adding a default.

The PRIMARY KEY column is the one used in `.onConflict(...)` in the projection. (The projection checkpoint table `projection_checkpoints` is created by the runtime — never add it to a slice migration.)

---

## Step 3 — Create `{SliceName}Projection.ts`

File: `src/slices/{context}/{SliceName}/{SliceName}Projection.ts`

A projection is an Emmett `projection()` (see `src/common/readModel.ts`) that turns a batch of UmaDB events into Knex statements. The runtime runs `handle` and the projection's checkpoint update in **one transaction** (`db` in the context is that transaction), so rows and position commit together.

```typescript
import {projection} from '../../../common/readModel';
import {type {EventA}, type {EventB}} from '../{Context}Events';

export const tableName = '{tablename}';

// TypeScript shape of one row in the read model
export type {SliceName}ReadModel = {
    id: string;
    // ... fields from slice.json readModel (snake_case columns -> camelCase here only if the route maps them)
};

type {SliceName}Events = {EventA} | {EventB};

export const {SliceName}Projection = projection<{SliceName}Events>({
    name: '{SliceName}Projection',
    canHandle: ['{EventA}', '{EventB}'],
    handle: async (events, {db}) => {
        for (const event of events) {
            switch (event.type) {
                case '{EventA}':
                    // Insert with upsert — use for create/update events
                    await db(tableName)
                        .withSchema('public')
                        .insert({
                            id:     event.data.id,
                            field1: event.data.field1,
                            field2: event.data.field2,
                        })
                        .onConflict('id')
                        .merge(['field1', 'field2']);
                    break;

                case '{EventB}':
                    // Delete — use for cancellation/removal events
                    await db(tableName)
                        .withSchema('public')
                        .where({id: event.data.id})
                        .delete();
                    break;
            }
        }
    },
    // Used by `REBUILD_PROJECTIONS=...`: empties the read model before a full replay
    truncate: async ({db}) => {
        await db(tableName).withSchema('public').delete();
    },
});
```

`handle` receives an ordered batch of Emmett `ReadEvent`s and the context `{db}`; per event: `event.type`, `event.data`, `event.metadata` (with `streamName`, `globalPosition`, plus whatever the command put into event metadata).

### Operation patterns

**Update only (record already exists):**
```typescript
await db(tableName).withSchema('public')
    .where({id: event.data.id})
    .update({field: event.data.field});
```

**Read-modify-write** (counters, lists) — the read is inside the same transaction as the write:
```typescript
const row = await db(tableName).withSchema('public')
    .where({id: event.data.id})
    .first();
if (!row) return;
await db(tableName).withSchema('public')
    .where({id: event.data.id})
    .update({count: row.count + 1});
```

Rules for `handle`:
- **Always use the `db` from the context** — never `getKnexInstance()` — or the write escapes the checkpoint transaction. Never call `db.destroy()`.
- **Idempotent** — upsert/delete by key. Delivery is at-least-once across crashes of the process.
- **No side effects** — no HTTP calls, no commands, no event appends. Reacting to events is an automation's job.
- **Do not throw** for an event that does not apply (e.g. update of a missing row) — ignore it. A throwing handler rolls the transaction back and stops the projection.

---

## Step 4 — Register the projection

File: `src/common/projections.ts`

Add one import and one entry to the `projections` array:

```typescript
import {{SliceName}Projection} from '../slices/{context}/{SliceName}/{SliceName}Projection';

export const projections: Projection<any>[] = [
    // ... existing projections ...
    {SliceName}Projection,
];
```

On start, the server runs one UmaDB consumer per projection that reads exactly the `canHandle` event types, resuming after the position stored in `projection_checkpoints`. To rebuild a read model from the full history, start once with `REBUILD_PROJECTIONS={SliceName}Projection` — it runs `truncate`, clears the checkpoint and replays.

---

## Step 5 — Create `{SliceName}.test.ts`

File: `src/slices/{context}/{SliceName}/{SliceName}.test.ts`

Runs the projection against a real PostgreSQL container (Testcontainers) with the actual Flyway migrations applied, so the schema matches production exactly. Events are fed with the `given` helper from `src/common/testHelpers.ts`.

```typescript
import {before, after, describe, it} from 'node:test';
import {PostgreSqlContainer, StartedPostgreSqlContainer} from '@testcontainers/postgresql';
import knex, {Knex} from 'knex';
import assert from 'assert';
import {given, runFlywayMigrations} from '../../../common/testHelpers';
import {{SliceName}Projection} from './{SliceName}Projection';

const TEST_ID = 'test-id-001';

describe('{SliceName} Specification', () => {
    let postgres: StartedPostgreSqlContainer;
    let db: Knex;

    before(async () => {
        postgres = await new PostgreSqlContainer('postgres').start();
        const connectionString = postgres.getConnectionUri();
        db = knex({client: 'pg', connection: connectionString});
        await runFlywayMigrations(connectionString);

        // Insert any prerequisite rows required by foreign keys:
        // await db('parent_table').withSchema('public').insert({...});
    });

    after(async () => {
        await db?.destroy();
        await postgres?.stop();
    });

    it('spec: {SliceName} - inserts row on {EventA}', async () => {
        await given({SliceName}Projection, db, [
            {type: '{EventA}', data: {id: TEST_ID, field1: 'expected-value'}},
        ]);

        const result = await db('{tablename}').withSchema('public').where({id: TEST_ID}).first();
        assert.ok(result, 'row should exist');
        assert.strictEqual(result.id, TEST_ID);
        assert.strictEqual(result.field1, 'expected-value');
    });

    it('spec: {SliceName} - removes row on {EventB}', async () => {
        await given({SliceName}Projection, db, [
            {type: '{EventA}', data: {id: TEST_ID, field1: 'value'}},
            {type: '{EventB}', data: {id: TEST_ID}},
        ]);

        const result = await db('{tablename}').withSchema('public').where({id: TEST_ID}).first();
        assert.strictEqual(result, undefined, 'row should be deleted');
    });
});
```

Write one `it` block per specification in the slice.json. The container and Flyway CLI must be available (Docker running, `flyway` on the PATH).

### Storyline-derived tests (optional)

> **Note beats**: an entry with `type: STORYLINE_NOTE` is a note the board author placed in the walkthrough — its `description` is markdown context (an assumption, an external condition, a time gap), and its `id` is not a board node. Read it as background for the beats around it, but it is never a step: skip it when looking for COMMAND/EVENT/READMODEL beats or judging which beats are adjacent, and never turn it into test setup or an assertion on its own.

`storylines[]` in slice.json is optional — present only when the board author explicitly built a walkthrough for this flow; most slices have none. When present, mine it for **additional** read-model-chain tests, on top of (never instead of) the specifications-derived tests above.

A storyline is `{ id, title, elements: [...] }`, where `elements` is an ordered list of beats — the same element can repeat to show its state at different points in the flow. A storyline embedded in this slice's slice.json already belongs entirely to this slice — no need to match beats against `readmodels[]` by id/title. Just scan for a pair of adjacent beats that are both `type: READMODEL`, with only EVENT beat(s) between them and no COMMAND beat in that run. That pair is one self-contained projection test:

- `given` — the cumulative ordered events from the start of the storyline through the intervening event beat(s)
- `then` — assert the read model matches the later READMODEL beat's `fields`/`examples`/`expectEmptyList`, same as a specifications-derived assertion

Put these in their own `describe` block, named after the storyline (same container/Flyway setup as above), so they're never confused with the exhaustive `specifications[]` suite. Clean the table between tests (`await db('{tablename}').withSchema('public').delete()` in `beforeEach`) so storyline state never leaks.

Skip a beat pair when a COMMAND beat sits in between (that half belongs to build-state-change's command-handler test, not this one) or when the run includes a SCREEN/AUTOMATION beat with no traceable event — don't fabricate a test for those; a one-line comment noting the storyline segment exists is enough.

---

## Step 6 — Create `routes.ts`

File: `src/slices/{context}/{SliceName}/routes.ts`

> **Pattern reference**: the template below is the full pattern — error mapping, and the mandatory `@openapi` annotation (Step 6a). If the project already has slices under `src/slices/`, open one of their `routes.ts` files first and match it.

```typescript
import {Request, Response, Router} from 'express';
import {WebApiSetup} from '@event-driven-io/emmett-expressjs';
import {getKnexInstance} from '../../../common/db';
import {{SliceName}ReadModel, tableName} from './{SliceName}Projection';

export const api = (): WebApiSetup => (router: Router): void => {

    /**
     * @openapi
     * /api/query/{slicename}-collection:
     *   get:
     *     tags: [{Context}]
     *     summary: {slice title from slice.json}
     *     description: {slice.json description — what this read model answers}
     *     parameters:
     *       - in: query
     *         name: _id
     *         required: false
     *         schema:
     *           type: string
     *         description: When set, returns the single row with this id instead of the full collection
     *     responses:
     *       '200':
     *         description: The {SliceName} read model
     *         content:
     *           application/json:
     *             schema:
     *               oneOf:
     *                 - $ref: '#/components/schemas/{SliceName}ReadModel'
     *                 - type: array
     *                   items:
     *                     $ref: '#/components/schemas/{SliceName}ReadModel'
     *       '500':
     *         description: Server error
     * components:
     *   schemas:
     *     {SliceName}ReadModel:
     *       type: object
     *       properties:
     *         id:
     *           type: string
     *         {fieldName}:
     *           type: string
     *           example: {the field's own example from slice.json, if it has one}
     */
    router.get('/api/query/{slicename}-collection', async (req: Request, res: Response) => {
        try {
            const id = req.query._id?.toString();

            const db = getKnexInstance();

            const data: {SliceName}ReadModel | {SliceName}ReadModel[] | null =
                id
                    ? (await db(tableName).withSchema('public').where({id}).first()) ?? null
                    : await db(tableName).withSchema('public').select('*');

            const sanitized = JSON.parse(
                JSON.stringify(data ?? [], (_, value) =>
                    typeof value === 'bigint' ? value.toString() : value,
                ),
            );

            return res.status(200).json(sanitized);
        } catch (err) {
            console.error(err);
            return res.status(500).json({ok: false, error: 'Server error'});
        }
    });
};
```

---

### Step 6a — OpenAPI annotation (required)

`src/swagger.ts` builds the published OpenAPI document by scanning `./src/slices/**/routes.ts` for `@openapi` JSDoc blocks. A handler without one is **invisible** in Swagger UI (`/api-docs`) and in `/swagger.json` — the endpoint works, but nobody can find it. `src/swagger.ts` is shared infra and outside a slice's commit scope, so the block in this slice's own `routes.ts` is the only place the endpoint can be documented. The `openapi-annotation` commit check rejects a `routes.ts` whose handlers have no matching block.

Everything in the block comes from slice.json — same rule as the code: no invented fields, no guessed types.

| slice.json field `type` | OpenAPI schema |
|---|---|
| `String` | `type: string` |
| `UUID` | `type: string`, `format: uuid` |
| `Int` | `type: integer`, `format: int32` |
| `Long` | `type: integer`, `format: int64` |
| `Double` | `type: number`, `format: double` |
| `Decimal` | `type: number` |
| `Boolean` | `type: boolean` |
| `Date` | `type: string`, `format: date` |
| `DateTime` | `type: string`, `format: date-time` |
| `Custom` | `type: object` |

Mapping rules:

- **path key** — the express path exactly as registered (a query read model has no path params; if you do add one, rewrite `:param` as `{param}`).
- **tags** — `[{Context}]`, the slice's context, so every slice of one context groups under one heading.
- **summary** — the slice title. **description** — slice.json `description`, plus any `comments[]` that explain what the read model answers.
- **schema properties** — exactly the read model fields from slice.json, the same set as the migration columns and the `{SliceName}ReadModel` type. Keep the JSON field spelling the route returns, not the snake_case column name, when they differ.
- **required** — omit it unless slice.json marks fields as mandatory; a projection row can legitimately be sparse.
- **example** — only from the field's own `example` in slice.json. A field with no example gets no `example:` line; do not invent one.
- **`components.schemas`** — declaring the read model once and `$ref`-ing it keeps the single-row and collection responses in sync. swagger-jsdoc merges the `components` block from every scanned file, so name the schema `{SliceName}ReadModel` to avoid colliding with another slice's.
- **responses** — `'200'` with the shape above, `'500'`.

A placeholder left unreplaced ships straight into the published spec, and `npm run build` will not catch it — open `/api-docs` and look at the rendered endpoint before marking the slice `Done`.

---

## Step 7 — Wire up the route

Find the application's router registration (usually `src/index.ts` or `src/app.ts`) and add:

```typescript
import {api as {SliceName}Api} from './slices/{context}/{SliceName}/routes';

{SliceName}Api()(router);
```

---

## UI Contract

**Only when handover is on** (the task's `Handover: on` line, else `"handover": true` in `.eventmodelers/config.json`; with it off, skip this section): once the read endpoint is built, invoke the `ui-contract` skill (read contract, `GET`): it publishes
the endpoint's contract as the `## UI Contract` section of the slice's feedback-lane markdown node, which the slice export then carries in `slice.json` `notes[]`. Do not restate the format here — the skill owns it
(a build kit may override it).

**Source for this stack:** derive the contract from the handler's `@openapi` block, using `../build-state-change/references/ui-contract-from-openapi.md`.

## Files to create / modify

```
src/slices/{context}/{SliceName}/
├── {SliceName}Projection.ts    ← projection logic (Knex)
├── {SliceName}.test.ts          ← projection tests (Testcontainers + Flyway)
└── routes.ts                    ← GET query endpoint

migrations/
└── V{N}__{tablename}.sql        ← table DDL

src/common/
└── projections.ts               ← register the projection
```

---

## Checklist

- [ ] Migration file created with the next version number and all columns (and no edit to an existing migration)
- [ ] `tableName` constant matches the migration table name exactly
- [ ] Projection registered in `src/common/projections.ts`
- [ ] `canHandle` lists every event type the projection reacts to (and only those)
- [ ] `truncate` empties exactly this projection's table
- [ ] `handle` uses only the `db` from its context, is idempotent, has no side effects and does not throw for events that do not apply
- [ ] Tests use `runFlywayMigrations()` to apply the real schema
- [ ] One test scenario per specification in slice.json
- [ ] Every field in the read model definition in slice.json has a column in the migration and a field in the TypeScript type — no invented columns
- [ ] Every event type in `events[]` is listed in the projection's `canHandle` — no assumed events
- [ ] No extra columns or fields were added beyond what slice.json defines
- [ ] No field names were assumed or guessed — if a field is not in slice.json, it is not in the code
- [ ] If `storylines[]` is present, a storyline-derived test was added for every isolable read-model-chain transition (adjacent READMODEL beats with only EVENT beats between them)
- [ ] `routes.ts` carries an `@openapi` JSDoc block above every handler, and its path key matches the registered route
- [ ] The documented response schema lists exactly the read model fields from slice.json — same set as the migration columns and the `{SliceName}ReadModel` type
