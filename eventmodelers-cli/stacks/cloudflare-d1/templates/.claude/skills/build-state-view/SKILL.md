---
name: build-state-view
description: Implements an emmett state-view slice (Pongo read model projection, tests, Hono route) on Cloudflare Workers + D1 from a slice.json definition
---

# Build State View Slice

> Before doing anything else, read the slice definition from `.slices/{Context}/{slicename}/slice.json`. This file is the **source of truth** for all fields, events, and read model shape. Never invent fields not defined there.

---

## What a State View Slice is

A state-view slice is a **read model projection**. It listens to events and keeps one [Pongo](https://github.com/event-driven-io/Pongo)
document per read model entry in a D1 collection. It does not emit events or process commands.

The projection is **inline**: it is registered in the event store, so its documents are updated in the same D1
transaction that appends the events. A read never lags behind a write, and there is no SQL migration to write — the
event store creates the collection when it migrates.

---

## Step 1 — Read the slice.json

From the slice definition, extract:
- **sliceName** — the projection name
- **context** — bounded context
- **events[]** — events this projection handles (its `canHandle` list)
- **readmodels[] / fields** — the fields of the read model document (a field with `idAttribute: true` identifies the document)
- **storylines[]** (optional) — present only when the board author built an explicit walkthrough for this flow; most slices have none. See "Storyline-derived tests" under Step 5.
> **Slice documentation**: the slice's own `description` (slice.json, top level — markdown with the general rules and information about the slice) states what the slice covers and which rules apply. Read it before building; its rules, defaults and constraints are requirements like the specifications (never override them, never invent beyond them), and an `## Implementation Guidelines` section in it is to be followed. Absent when the slice has none.

> **Chapter info**: if `chapters.json` exists in the context folder (next to `index.json`, the parent of the slice's folder), read it too. Take the entry whose `id` equals the slice's `chapterId`: its `description` (markdown on what the chapter covers) and, for the lane the slice's elements sit in (match their `lane` / `aggregate` to a lane `label`), that lane's `description`. They carry the same weight as the slice documentation — rules, defaults and constraints are requirements, an `## Implementation Guidelines` section is to be followed — and where they conflict with the slice's own `description`, the slice wins. Skip silently when the file, the entry or the descriptions are absent.
> **Comments & description**: Each element (commands, events, readmodels, processors, screens, tables) carries a `comments: string[]` array (board comments on that node) and a `description` field. The slice itself also has `comments: string[]`. Use these as implementation hints — pass them as code comments, documentation, or validation logic where they add value. When done, resolve each used comment: `POST <BASE_URL>/api/org/<ORG_ID>/boards/<BOARD_ID>/nodes/<nodeId>/comments/<commentId>/resolve` (get comment IDs first via GET on the same path without the last two segments).


---

## Step 2 — Decide the document identity

Every Pongo document has an `_id`. Pick the projection kind from the read model's identity:

| Read model shape | Projection | `_id` |
|---|---|---|
| One document per event stream (e.g. one per cart, keyed by the stream id) | `pongoSingleStreamProjection` | the stream name |
| One document per value of a field (e.g. one per item, per product, per user), events from many streams | `pongoMultiStreamProjection` with `getDocumentId` | the `idAttribute` field from slice.json |

Use the field slice.json marks with `idAttribute: true` as the document identity. If several fields are id
attributes, pick the one that is unique per document (the most specific one); record the choice as a code comment.

Field types in the TypeScript document type: `String`/`UUID` → `string`, `Int`/`Long`/`Double`/`Decimal` → `number`,
`Boolean` → `boolean`, `Date`/`DateTime` → `Date`, `Custom` → an object type, `cardinality: "List"` → an array.
Never store a `bigint` in a document field the route returns (JSON cannot serialize it).

---

## Step 3 — Create `{SliceName}Projection.ts`

File: `src/slices/{context}/{SliceName}/{SliceName}Projection.ts`

### Full structure (one document per field value)

```typescript
import type { ReadEvent } from '@event-driven-io/emmett';
import {
  pongoMultiStreamProjection,
  type SQLiteReadEventMetadata,
} from '@event-driven-io/emmett-sqlite';
import { pongoSchema } from '@event-driven-io/pongo';
import type { {EventA}, {EventB} } from '../{Context}Events';

// One document of the read model — fields from slice.json readmodels[].fields
export type {SliceName}ReadModel = {
  _id: string;
  // ... fields from slice.json
};

// The collection's name is the D1 table name. Name it after the read model, camelCase.
export const {sliceName}Collection = pongoSchema.collection<{SliceName}ReadModel>('{sliceName}');

type {SliceName}Events = {EventA} | {EventB};

// Pure function: returns the new document, or null to delete it.
export const evolve = (
  document: {SliceName}ReadModel | null,
  { type, data }: ReadEvent<{SliceName}Events, SQLiteReadEventMetadata>,
): {SliceName}ReadModel | null => {
  switch (type) {
    case '{EventA}':
      // create or replace
      return {
        _id: data.{idField},
        // ... map every read model field from the event data
      };
    case '{EventB}':
      // update an existing document — skip events for documents that do not exist
      if (document === null) return null;
      return { ...document /* changed fields */ };
  }
};

export const {sliceName}Projection = pongoMultiStreamProjection({
  collectionName: {sliceName}Collection.tableName,
  collectionOptions: { definition: {sliceName}Collection },
  getDocumentId: (event) => event.data.{idField},
  evolve,
  canHandle: ['{EventA}', '{EventB}'],
});
```

Every event in `canHandle` must carry the id field `getDocumentId` reads. If an event does not, it cannot update this
read model by id — leave it out and record why as a code comment (or use a single-stream projection if the stream id
is the identity).

### One document per stream

```typescript
import { pongoSingleStreamProjection } from '@event-driven-io/emmett-sqlite';

export const {sliceName}Projection = pongoSingleStreamProjection({
  collectionName: {sliceName}Collection.tableName,
  collectionOptions: { definition: {sliceName}Collection },
  evolve, // document._id is the stream name
  canHandle: ['{EventA}', '{EventB}'],
});
```

### Document patterns in `evolve`

| Event effect | Return |
|---|---|
| Create or replace the document | the full new document |
| Change some fields | `{ ...document, field: newValue }` (return `null` if `document` is `null` and the event cannot create it) |
| Remove the document | `null` |
| Accumulate (counts, totals, lists) | compute from `document` (`(document?.count ?? 0) + 1`, `[...(document?.items ?? []), item]`) |

Keep `evolve` pure: no I/O, no `Date.now()`, no random values. Everything comes from the event and the current document.

### Indexes (optional)

When the route queries by a field other than `_id`, declare an index so D1 does not scan the table:

```typescript
export const {sliceName}Collection = pongoSchema.collection<{SliceName}ReadModel>('{sliceName}', {
  indexes: {
    by{Field}: pongoSchema.index('{sliceName}_by_{field}', ['{field}']),
  },
});
```

---

## Step 4 — Register the projection in the event store

File: `src/common/eventStore.ts`

Add one import and one entry to `readModelProjections` — nothing else in the file changes:

```typescript
import { {sliceName}Projection } from '../slices/{context}/{SliceName}/{SliceName}Projection';

const readModelProjections: SQLiteProjectionDefinition<any>[] = [
  // ... existing projections ...
  {sliceName}Projection,
];
```

The next migration (automatic outside production on the first request; `POST /_system/migrations` in production —
`npm run deploy` calls it) creates the collection.

---

## Step 5 — Create `{SliceName}.test.ts`

File: `src/slices/{context}/{SliceName}/{SliceName}.test.ts`

Test the projection's `evolve` directly: feed it the events of each specification and assert the resulting document.
It needs no database and runs in milliseconds.

```typescript
import type { ReadEvent } from '@event-driven-io/emmett';
import type { SQLiteReadEventMetadata } from '@event-driven-io/emmett-sqlite';
import { describe, expect, it } from 'vitest';
import type { {EventA}, {EventB} } from '../{Context}Events';
import { evolve, type {SliceName}ReadModel } from './{SliceName}Projection';

type {SliceName}Events = {EventA} | {EventB};

// Replays the events in order, the way the event store does.
const project = (...events: {SliceName}Events[]) =>
  events
    .map(
      (event, index) =>
        ({
          ...event,
          metadata: {
            ...event.metadata,
            messageId: crypto.randomUUID(),
            streamName: '{stream-id}',
            streamPosition: BigInt(index + 1),
            globalPosition: String(index + 1),
          },
        }) as ReadEvent<{SliceName}Events, SQLiteReadEventMetadata>,
    )
    .reduce<{SliceName}ReadModel | null>(evolve, null);

const {eventA}: {EventA} = {
  type: '{EventA}',
  data: {
    // ... test values (use the fields' examples from slice.json where present)
  },
  metadata: {},
};

describe('{SliceName}', () => {
  it('spec: {specification title}', () => {
    expect(project({eventA})).toEqual({
      _id: '{expected id}',
      // ... every read model field
    });
  });

  it('spec: {specification where the document is removed}', () => {
    expect(project({eventA}, {eventB})).toBeNull();
  });
});
```

Write one `it` block per specification in the slice.json, named `spec: {specification title}`. A specification whose
`then` is an empty list expects `null` (no document). For a projection keyed by a field, replay only the events of
one document per test; for several documents, call `project` once per document.

### Storyline-derived tests (optional)

> **Note beats**: an entry with `type: STORYLINE_NOTE` is a note the board author placed in the walkthrough — its `description` is markdown context (an assumption, an external condition, a time gap), and its `id` is not a board node. Read it as background for the beats around it, but it is never a step: skip it when looking for COMMAND/EVENT/READMODEL beats or judging which beats are adjacent, and never turn it into test setup or an assertion on its own.

`storylines[]` in slice.json is optional — present only when the board author explicitly built a walkthrough for this flow; most slices have none. When present, mine it for **additional** read-model-chain tests, on top of (never instead of) the specifications-derived tests above.

A storyline is `{ id, title, elements: [...] }`, where `elements` is an ordered list of beats — the same element can repeat to show its state at different points in the flow. A storyline embedded in this slice's slice.json already belongs entirely to this slice — no need to match beats against `readmodels[]` by id/title. Just scan for a pair of adjacent beats that are both `type: READMODEL`, with only EVENT beat(s) between them and no COMMAND beat in that run. That pair is one self-contained projection test:

- `given` — the cumulative ordered events from the start of the storyline through the intervening event beat(s)
- `then` — assert the read model matches the later READMODEL beat's `fields`/`examples`/`expectEmptyList`, same as a specifications-derived assertion

Put these in their own `describe` block, named after the storyline, so they're never confused with the exhaustive `specifications[]` suite:

```typescript
describe('{SliceName} Storyline: {storyline.title}', () => {
    it('spec: {storyline.title} — after {EventA}', async () => {
        // same given([...]).when([]).then(assertReadModel) shape as above
    });
});
```

Skip a beat pair when a COMMAND beat sits in between (that half belongs to build-state-change's command-handler test, not this one) or when the run includes a SCREEN/AUTOMATION beat with no traceable event — don't fabricate a test for those; a one-line comment noting the storyline segment exists is enough.

---

## Step 6 — Create `routes.ts`

File: `src/slices/{context}/{SliceName}/routes.ts`

> **Pattern reference**: the template below is the full pattern — the query and the mandatory `@openapi` annotation (Step 6a). If the project already has slices under `src/slices/`, open one of their `routes.ts` files first and match it.

```typescript
import { NotFoundError } from '@event-driven-io/emmett';
import { OK, type WebApiSetup } from '@event-driven-io/emmett-honojs';
import { pongoDb } from '../../../common/pongo';
import { {sliceName}Collection, type {SliceName}ReadModel } from './{SliceName}Projection';

export const api = (): WebApiSetup => (router) => {
  const collection = pongoDb.collection<{SliceName}ReadModel>({sliceName}Collection.tableName);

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
   *         description: When set, returns the single document with this id instead of the full collection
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
   *       '404':
   *         description: No document with this _id
   *       '500':
   *         description: Server error
   * components:
   *   schemas:
   *     {SliceName}ReadModel:
   *       type: object
   *       properties:
   *         _id:
   *           type: string
   *         {fieldName}:
   *           type: string
   *           example: {the field's own example from slice.json, if it has one}
   */
  router.get('/api/query/{slicename}-collection', async (context) => {
    const id = context.req.query('_id');

    if (id) {
      const document = await collection.findOne({ _id: id });
      if (document === null) throw new NotFoundError({ id, type: '{SliceName}' });
      return OK({ context, body: toResponse(document) });
    }

    const documents = await collection.find({});
    return OK({ context, body: documents.map(toResponse) });
  });
};

// Pongo adds an internal _version (a bigint) to every document; it is not part of the read model.
const toResponse = ({ _version, ...document }: {SliceName}ReadModel & { _version?: bigint }) => document;
```

Query by other fields with a Pongo filter, e.g. `collection.find({ customerId })` (declare an index for it, Step 3).
Read `/api/query/...?{field}=...` parameters with `context.req.query('{field}')` and document each in the `@openapi`
block.

---

### Step 6a — OpenAPI annotation (required)

`scripts/openapi.ts` builds the published OpenAPI document by scanning `./src/slices/**/routes.ts` for `@openapi` JSDoc blocks (Workers cannot read source files at runtime, so it runs before `dev`, `build` and `deploy`). A handler without one is **invisible** in Swagger UI (`/api-docs`) and in `/swagger.json` — the endpoint works, but nobody can find it. `scripts/openapi.ts` is shared infra and outside a slice's commit scope, so the block in this slice's own `routes.ts` is the only place the endpoint can be documented. The `openapi-annotation` commit check rejects a `routes.ts` whose handlers have no matching block.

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

- **path key** — the Hono path exactly as registered (a query read model has no path params; if you do add one, rewrite `:param` as `{param}`).
- **tags** — `[{Context}]`, the slice's context, so every slice of one context groups under one heading.
- **summary** — the slice title. **description** — slice.json `description`, plus any `comments[]` that explain what the read model answers.
- **schema properties** — exactly the read model fields from slice.json, the same set as the `{SliceName}ReadModel` type (its `_id` included, since the route returns it).
- **required** — omit it unless slice.json marks fields as mandatory; a projection row can legitimately be sparse.
- **example** — only from the field's own `example` in slice.json. A field with no example gets no `example:` line; do not invent one.
- **`components.schemas`** — declaring the read model once and `$ref`-ing it keeps the single-row and collection responses in sync. `scripts/openapi.ts` (swagger-jsdoc) merges the `components` block from every scanned file, so name the schema `{SliceName}ReadModel` to avoid colliding with another slice's.
- **responses** — `'200'` with the shape above, `'404'` when a single document is requested and missing, `'500'`.

A placeholder left unreplaced ships straight into the published spec, and `npm run build:ts` will not catch it — run `npm run openapi` and check `/api-docs` (or `src/common/openapi.json`) before marking the slice `Done`.

---

## Step 7 — Register the route

Add the slice to `src/common/slices.ts` — one import and one entry, nothing else in the file changes:

```typescript
import { api as {SliceName}Api } from '../slices/{context}/{SliceName}/routes';

export const sliceApis: WebApiSetup[] = [
  // ... existing slices ...
  {SliceName}Api(),
];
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
├── {SliceName}Projection.ts    ← read model type, collection, evolve, projection
├── {SliceName}.test.ts          ← evolve tests, one per specification
└── routes.ts                    ← GET query endpoint

src/common/
├── eventStore.ts                ← add the projection to readModelProjections
└── slices.ts                    ← register the route
```

---

## Checklist

- [ ] The document type has exactly the read model fields from slice.json, plus `_id` — no invented fields, none missing
- [ ] `_id` is the stream name (single-stream) or the slice.json `idAttribute` field (multi-stream)
- [ ] `canHandle` lists every event type the projection reacts to — no assumed events
- [ ] `evolve` is pure and returns `null` to delete a document
- [ ] The projection is registered in `src/common/eventStore.ts` and the route in `src/common/slices.ts`
- [ ] One test per specification in slice.json, named `spec: {specification title}`
- [ ] No `bigint` reaches the response (`_version` is stripped)
- [ ] No field names were assumed or guessed — if a field is not in slice.json, it is not in the code
- [ ] If `storylines[]` is present, a storyline-derived test was added for every isolable read-model-chain transition (adjacent READMODEL beats with only EVENT beats between them)
- [ ] `routes.ts` carries an `@openapi` JSDoc block above every handler, and its path key matches the registered route
- [ ] The documented response schema lists exactly the read model fields from slice.json — the same set as the `{SliceName}ReadModel` type
