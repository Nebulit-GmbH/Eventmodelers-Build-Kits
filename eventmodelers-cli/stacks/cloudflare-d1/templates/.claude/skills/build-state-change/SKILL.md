---
name: build-state-change
description: Implements an emmett state-change slice (command handler, tests, Hono route) on Cloudflare Workers + D1 from a slice.json definition
---

# Build State Change Slice

> Before doing anything else, read the slice definition from `.slices/{Context}/{slicename}/slice.json`. This file is the **source of truth** for all fields, events, and metadata. Never invent fields not defined there.

---

## What a State Change Slice is

A state-change slice processes a command using event sourcing. It:
1. Loads the current state by replaying the stream's past events (`evolve`)
2. Validates the command against that state (`decide`)
3. Returns new events if valid, throws if not

Events are stored in Cloudflare D1 by Emmett's SQLite event store (`src/common/eventStore.ts`).

---

## Step 1 — Read the slice.json

From the slice definition, extract:
- **sliceName** — the slice title (becomes the Command name)
- **context** — the bounded context (used to find `[Context]Events.ts`)
- **commands[]** — list of commands with their data fields
- **events[]** — list of events emitted by each command
- **specifications[]** — test scenarios (given/when/then)
- **storylines[]** (optional) — present only when the board author built an explicit walkthrough for this flow; most slices have none. See "Storyline-derived tests" under Step 4.
> **Slice documentation**: the slice's own `description` (slice.json, top level — markdown with the general rules and information about the slice) states what the slice covers and which rules apply. Read it before building; its rules, defaults and constraints are requirements like the specifications (never override them, never invent beyond them), and an `## Implementation Guidelines` section in it is to be followed. Absent when the slice has none.

> **Chapter info**: if `chapters.json` exists in the context folder (next to `index.json`, the parent of the slice's folder), read it too. Take the entry whose `id` equals the slice's `chapterId`: its `description` (markdown on what the chapter covers) and, for the lane the slice's elements sit in (match their `lane` / `aggregate` to a lane `label`), that lane's `description`. They carry the same weight as the slice documentation — rules, defaults and constraints are requirements, an `## Implementation Guidelines` section is to be followed — and where they conflict with the slice's own `description`, the slice wins. Skip silently when the file, the entry or the descriptions are absent.
> **Comments & description**: Each element (commands, events, readmodels, processors, screens, tables) carries a `comments: string[]` array (board comments on that node) and a `description` field. The slice itself also has `comments: string[]`. Use these as implementation hints — pass them as code comments, documentation, or validation logic where they add value. When done, resolve each used comment: `POST <BASE_URL>/api/org/<ORG_ID>/boards/<BOARD_ID>/nodes/<nodeId>/comments/<commentId>/resolve` (get comment IDs first via GET on the same path without the last two segments).


---

## Step 2 — Ensure the shared events union exists

Each context has one `{Context}Events.ts` file that exports a union of all event types.

File location: `src/slices/{context}/{Context}Events.ts` (or wherever the existing one lives — search for it).

### Event type shape

```typescript
import type { Event } from '@event-driven-io/emmett';

type CommonMeta = {
  correlation_id?: string;
  causation_id?: string;
  userId?: string;
};

export type {EventName} = Event<
  '{EventName}',
  {
    // data fields from slice.json
  },
  CommonMeta
>;

// Add the new event to the union
export type {Context}Events = /* existing events */ | {EventName};
```

Add each new event type and update the union. Do NOT remove existing types.

Field types: `String`/`UUID` → `string`, `Int`/`Long`/`Double`/`Decimal` → `number`, `Boolean` → `boolean`,
`Date`/`DateTime` → `Date` in events (they are stored as JSON and read back as `Date`), `Custom` → an object type.
A field with `cardinality: "List"` is an array.

---

## Step 3 — Create `{SliceName}Command.ts`

File: `src/slices/{context}/{SliceName}/{SliceName}Command.ts`

### Full structure

```typescript
import { CommandHandler, EmmettError, type Command } from '@event-driven-io/emmett';
import { eventStore } from '../../../common/eventStore';
import type { {Context}Events } from '../{Context}Events';

// 1. Command type — data fields come from slice.json commands[]
export type {SliceName}Command = Command<
  '{SliceName}',
  {
    // ... data fields from the slice definition
  },
  { correlation_id?: string; causation_id?: string }
>;

// 2. State — only fields needed for validation
export type {SliceName}State = {
  // e.g. { created: boolean } or { processedIds: string[] }
  // Use {} if no validation state is needed
};

export const initialState = (): {SliceName}State => ({
  // initial values
});

// 3. Evolve — pure function, updates state from past events
export const evolve = (state: {SliceName}State, event: {Context}Events): {SliceName}State => {
  switch (event.type) {
    case '{EmittedEventName}':
      return { ...state /* update field */ };
    default:
      return state;
  }
};

// 4. Decide — validates the command, returns events or throws
export const decide = (command: {SliceName}Command, state: {SliceName}State): {Context}Events[] => {
  // business rule from slice.json specifications — a rejected command throws
  // EmmettError with errorCode 409; the API answers 409 with problem details.
  if (/* rule broken */ false)
    throw new EmmettError({ errorCode: 409, message: '{rule from the specification}' });

  return [
    {
      type: '{EmittedEventName}',
      data: {
        // ... map all fields from command.data per slice.json
      },
      metadata: {
        correlation_id: command.metadata?.correlation_id,
        causation_id: command.metadata?.causation_id,
      },
    },
  ];
};

// 5. CommandHandler + exported handle function
const handle = CommandHandler<{SliceName}State, {Context}Events>({ evolve, initialState });

export const handle{SliceName} = async (
  id: string,
  command: {SliceName}Command,
  expectedStreamVersion?: bigint,
) => {
  const { nextExpectedStreamVersion, lastEventGlobalPosition } = await handle(
    eventStore,
    id,
    (state) => decide(command, state),
    expectedStreamVersion === undefined ? undefined : { expectedStreamVersion },
  );
  return { nextExpectedStreamVersion, lastEventGlobalPosition };
};
```

### State complexity guide

| Scenario | State shape |
|----------|-------------|
| Simple create-once | `{ created: boolean }` |
| Idempotency by id | `{ processedIds: string[] }` |
| Count validation | `{ count: number }` |
| No validation needed | `{}` (empty object) |

Keep state JSON-friendly (arrays, not `Set`/`Map`) so it is easy to assert in tests.

### Idempotent commands

When a specification says repeating the command changes nothing, `decide` returns `[]` instead of throwing:
nothing is appended and the stream version stays the same.

---

## Step 4 — Create `{SliceName}.test.ts`

File: `src/slices/{context}/{SliceName}/{SliceName}.test.ts`

Use `DeciderSpecification` for unit tests, with Vitest. Derive test scenarios from `specifications[]` in the slice.json.
Tests run inside the Workers runtime (`@cloudflare/vitest-plugin`), so importing the command file (which imports the
event store) is fine.

```typescript
import { DeciderSpecification, EmmettError } from '@event-driven-io/emmett';
import { describe, it } from 'vitest';
import { decide, evolve, initialState, type {SliceName}Command } from './{SliceName}Command';

const given = DeciderSpecification.for({ decide, evolve, initialState });

const command: {SliceName}Command = {
  type: '{SliceName}',
  data: {
    // ... test values (use the fields' examples from slice.json where present)
  },
  metadata: {},
};

describe('{SliceName}', () => {
  it('spec: {specification title}', () =>
    given([])
      .when(command)
      .then([
        {
          type: '{EmittedEventName}',
          data: {
            // ... expected event data
          },
          metadata: {},
        },
      ]));

  it('spec: {failing specification title}', () =>
    given([
      { type: '{EmittedEventName}', data: { /* ... */ }, metadata: {} },
    ])
      .when(command)
      .thenThrows((error: EmmettError) => error.errorCode === 409));

  it('spec: {idempotent specification title}', () =>
    given([{ type: '{EmittedEventName}', data: { /* ... */ }, metadata: {} }])
      .when(command)
      .thenNothingHappened());
});
```

Add one `it` per specification in the slice.json. If the spec has no precondition events, use `given([])`.
Name each test `spec: {specification title}` so it maps back to slice.json.

### Storyline-derived tests (optional)

> **Note beats**: an entry with `type: STORYLINE_NOTE` is a note the board author placed in the walkthrough — its `description` is markdown context (an assumption, an external condition, a time gap), and its `id` is not a board node. Read it as background for the beats around it, but it is never a step: skip it when looking for COMMAND/EVENT/READMODEL beats or judging which beats are adjacent, and never turn it into test setup or an assertion on its own.

`storylines[]` in slice.json (optional — only present when the board author built an explicit walkthrough) can also supply command-handler tests, in addition to the specifications-derived ones above. A storyline embedded in this slice's slice.json already belongs entirely to this slice — no need to match beats against `commands[]` by id/title. Just scan each storyline's ordered `elements` for a `type: COMMAND` beat, followed by its emitted EVENT beat(s):

- `given` — the cumulative ordered events from the start of the storyline up to (not including) the command beat
- `when` — the command, built from that beat's `fields`
- `then` — the following EVENT beat(s)' data

Put these in their own `describe` block named after the storyline (same pattern as build-state-view's Storyline-derived tests section). Don't try to also assert read-model state in this test — a `DeciderSpecification` test only sees emitted events, never a materialized read model; the READMODEL half of the same storyline segment is build-state-view's job, not this skill's.

---

## Step 5 — Create `routes.ts`

File: `src/slices/{context}/{SliceName}/routes.ts`

> **Pattern reference**: the template below is the full pattern — the `@openapi` annotation (Step 5a), optimistic concurrency and the response. If the project already has slices under `src/slices/`, open one of their `routes.ts` files first and match it.

Error handling needs no try/catch: Emmett's problem-details middleware turns an `EmmettError` with
`errorCode: 409` into `409 Conflict`, a stale `If-Match` into `412 Precondition Failed`, and anything else into `500`,
each as an RFC 9457 problem details body.

```typescript
import { assertNotEmptyString } from '@event-driven-io/emmett';
import {
  getETagValueFromIfMatch,
  HttpResponse,
  toWeakETag,
  type WebApiSetup,
} from '@event-driven-io/emmett-honojs';
import { handle{SliceName}, type {SliceName}Command } from './{SliceName}Command';

export const api = (): WebApiSetup => (router) => {
  /**
   * @openapi
   * /api/{slicename}/{id}:
   *   post:
   *     tags: [{Context}]
   *     summary: {slice title from slice.json}
   *     description: {slice.json description — plus any comments that explain the endpoint}
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema:
   *           type: string
   *         description: Stream id this command is applied to
   *       - in: header
   *         name: If-Match
   *         required: false
   *         schema:
   *           type: string
   *         description: The ETag of the last read (W/"<version>"); the command fails with 412 if the stream changed since
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [{command fields without optional: true}]
   *             properties:
   *               {fieldName}:
   *                 type: string
   *                 example: {the field's own example from slice.json, if it has one}
   *     responses:
   *       '201':
   *         description: Accepted — {EmittedEventName} appended
   *         headers:
   *           ETag:
   *             schema:
   *               type: string
   *         content:
   *           application/json:
   *             schema:
   *               type: object
   *               properties:
   *                 ok:
   *                   type: boolean
   *                 next_expected_stream_version:
   *                   type: string
   *                 last_event_global_position:
   *                   type: string
   *       '409':
   *         description: {the EmmettError message — one line per rule that rejects the command}
   *       '412':
   *         description: The stream changed since the If-Match version
   *       '500':
   *         description: Server error
   */
  router.post('/api/{slicename}/:id', async (context) => {
    const id = assertNotEmptyString(context.req.param('id'));
    const body = await context.req.json<{ /* command fields read from the body */ }>();
    const correlationId = context.req.header('correlation_id') ?? id;

    const command: {SliceName}Command = {
      type: '{SliceName}',
      data: {
        // ... map from the path param and body, per slice.json
      },
      metadata: { correlation_id: correlationId, causation_id: id },
    };

    const expectedStreamVersion = context.req.header('If-Match')
      ? BigInt(getETagValueFromIfMatch(context))
      : undefined;

    const { nextExpectedStreamVersion, lastEventGlobalPosition } = await handle{SliceName}(
      id,
      command,
      expectedStreamVersion,
    );

    return HttpResponse({
      context,
      statusCode: 201,
      eTag: toWeakETag(nextExpectedStreamVersion),
      body: {
        ok: true,
        next_expected_stream_version: nextExpectedStreamVersion.toString(),
        last_event_global_position: lastEventGlobalPosition.toString(),
      },
    });
  });
};
```

Return values must be JSON-safe: convert every `bigint` (stream versions, global positions) to a string.

---

### Step 5a — OpenAPI annotation (required)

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

- **path key** — the Hono path with `:param` rewritten as `{param}` (`/api/foo/:id` → `/api/foo/{id}`). If the two disagree, Swagger publishes a path that does not exist.
- **tags** — `[{Context}]`, the slice's context, so every slice of one context groups under one heading.
- **summary** — the slice title. **description** — slice.json `description`, plus any `comments[]` that explain what the endpoint does.
- **requestBody properties** — exactly `commands[].fields`, minus the ones taken from the URL path or a header. Types from the table above.
- **required** — every command field not marked `optional: true`.
- **example** — only from the field's own `example` in slice.json. A field with no example gets no `example:` line; do not invent one.
- **responses** — `'201'` with the body the handler actually returns; one `'409'` line per rule that throws `EmmettError` (i.e. per failing specification); `'412'` for the `If-Match` check; `'500'`.

A placeholder left unreplaced ships straight into the published spec, and `npm run build:ts` will not catch it — run `npm run openapi` and check `/api-docs` (or `src/common/openapi.json`) before marking the slice `Done`.

---

## Step 6 — Register the route

Workers have no file system to discover routes from, so add the slice to `src/common/slices.ts` — one import and one
entry, nothing else in the file changes:

```typescript
import { api as {SliceName}Api } from '../slices/{context}/{SliceName}/routes';

export const sliceApis: WebApiSetup[] = [
  // ... existing slices ...
  {SliceName}Api(),
];
```

---

## Key patterns

- **Metadata optional chaining**: always use `command.metadata?.correlation_id` (metadata may be absent in tests)
- **Reject with `EmmettError`**: `throw new EmmettError({ errorCode: 409, message: '...' })` — the API maps it to `409`
- **Idempotency**: track processed ids in state; `decide` returns `[]` for a repeat
- **Stream id**: pass the aggregate id as the first argument to `handle{SliceName}(id, command)`
- **No side effects in evolve**: evolve must be a pure function; all side effects go in decide or the route
- **Nothing at module load**: no `crypto.randomUUID()`, `Date.now()`-based ids or I/O outside a function — Workers forbid it in global scope

---

## UI Contract

**Only when handover is on** (the task's `Handover: on` line, else `"handover": true` in `.eventmodelers/config.json`; with it off, skip this section): once the command endpoint is built, invoke the `ui-contract` skill (write contract, `POST`): it publishes
the endpoint's contract as the `## UI Contract` section of the slice's feedback-lane markdown node, which the slice export then carries in `slice.json` `notes[]`. Do not restate the format here — the skill owns it
(a build kit may override it).

**Source for this stack:** derive the contract from the handler's `@openapi` block, using `references/ui-contract-from-openapi.md`.

## Files to create

```
src/slices/{context}/{SliceName}/
├── {SliceName}Command.ts    ← command handler (decide/evolve/handle)
├── {SliceName}.test.ts      ← DeciderSpecification tests
└── routes.ts                ← Hono POST endpoint

src/slices/{context}/
└── {Context}Events.ts       ← add new event types here (update union)

src/common/
└── slices.ts                ← register the route
```

---

## Final Verification: Does the Implementation Match slice.json?

Before marking this slice as `Done`, verify the implementation against slice.json:

- [ ] Every field in `commands[].data` has a corresponding field in the Command type — no invented fields, none missing
- [ ] Every event in `events[]` has a corresponding type in `{Context}Events.ts` — names match exactly
- [ ] Every field in each event's data has a corresponding field in the TypeScript event type
- [ ] Every entry in `specifications[]` maps to a test case in `{SliceName}.test.ts`
- [ ] No business rules, defaults, or constraints were added that do not appear in slice.json `description` or `comments`
- [ ] No field names were assumed or guessed — if a field is not in slice.json, it is not in the code
- [ ] If `storylines[]` is present, a storyline-derived test was added for every COMMAND beat matching this slice's command
- [ ] The route is registered in `src/common/slices.ts`
- [ ] `routes.ts` carries an `@openapi` JSDoc block above every handler, and its path key matches the registered route with `:param` written as `{param}`
- [ ] The documented request body is exactly `commands[].fields`, and every rule that throws `EmmettError` has a `'409'` line — no undocumented fields, no invented ones
