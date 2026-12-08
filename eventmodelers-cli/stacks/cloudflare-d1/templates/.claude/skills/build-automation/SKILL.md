---
name: build-automation
description: Implements an emmett automation slice (reactor + command handler) on Cloudflare Workers + D1 from a slice.json definition
---

# Build Automation Slice

> Before doing anything else, read the slice definition from `.slices/{Context}/{slicename}/slice.json`. This file is the **source of truth** for which trigger event drives the automation and what command it fires.

---

## What an Automation Slice is

An automation slice reacts to events from the event store and fires a command in response — an event-driven **reactor**.

Architecture:

```
Event Store (D1)
    │  (TriggerEvent appended by another slice)
    ▼
processor.ts   ← reactor options — maps the event to a command
    │
    ▼
{SliceName}Command.ts   ← command handler (decide/evolve)
    │
    ▼
Event Store   ← new events appended
```

An automation slice is a **state-change slice with a reactor**. Always build the command handler first, then the processor.

### How reactors run on Workers

A Worker cannot keep a polling loop alive between requests, so reactors do not run continuously.
`src/common/processors.ts` (shared infra — do not change it) creates every registered reactor, reads the events each
one has not handled yet from its stored checkpoint, handles them, and stops when none are left. It runs:

- every minute, from the Cron Trigger in `wrangler.jsonc`;
- on demand, from `POST /_system/processors` (bearer `MIGRATION_TOKEN`) — use it locally to run automations now.

Each processor stores its checkpoint after handling a message, so a message is handled **at least once**: make the
command idempotent (see Step 2).

---

## Step 1 — Read the slice.json

From the slice definition, extract:
- **sliceName** — the command being fired by the automation
- **context** — bounded context
- **processors[]** — each processor defines:
  - `triggerEvent` — the event that starts the automation
  - `command` — the command to fire
  - `processorId` — unique kebab-case identifier
- **commands[]** — command data fields
- **events[]** — events emitted by the command
- **storylines[]** (optional) — present only when the board author built an explicit walkthrough for this flow; most slices have none. See the note at the end of Step 2.
> **Slice documentation**: the slice's own `description` (slice.json, top level — markdown with the general rules and information about the slice) states what the slice covers and which rules apply. Read it before building; its rules, defaults and constraints are requirements like the specifications (never override them, never invent beyond them), and an `## Implementation Guidelines` section in it is to be followed. Absent when the slice has none.

> **Chapter info**: if `chapters.json` exists in the context folder (next to `index.json`, the parent of the slice's folder), read it too. Take the entry whose `id` equals the slice's `chapterId`: its `description` (markdown on what the chapter covers) and, for the lane the slice's elements sit in (match their `lane` / `aggregate` to a lane `label`), that lane's `description`. They carry the same weight as the slice documentation — rules, defaults and constraints are requirements, an `## Implementation Guidelines` section is to be followed — and where they conflict with the slice's own `description`, the slice wins. Skip silently when the file, the entry or the descriptions are absent.
> **Comments & description**: Each element (commands, events, readmodels, processors, screens, tables) carries a `comments: string[]` array (board comments on that node) and a `description` field. The slice itself also has `comments: string[]`. Use these as implementation hints — pass them as code comments, documentation, or validation logic where they add value. When done, resolve each used comment: `POST <BASE_URL>/api/org/<ORG_ID>/boards/<BOARD_ID>/nodes/<nodeId>/comments/<commentId>/resolve` (get comment IDs first via GET on the same path without the last two segments).


---

## Step 2 — Build the command handler

Follow the **build-state-change** skill to create:
- `{SliceName}Command.ts` (Command type, evolve, decide, handle{SliceName})
- `{SliceName}.test.ts` (DeciderSpecification tests)

**Make the command idempotent**: the reactor can see the same trigger event twice (a run that fails after appending
retries the message). Track what was already processed in the state, and have `decide` return `[]` for a repeat.
Add a test for it (`thenNothingHappened()`).

**Do NOT create a `routes.ts`** for automations — the command is fired internally by the processor, not via HTTP.

**No `routes.ts` also means no OpenAPI block** — an automation has no HTTP surface, so it contributes nothing to `/api-docs` or `/swagger.json`. If the slice also defines a todo-list read model that is queried over HTTP, that endpoint belongs to **build-state-view**, and its `@openapi` annotation is required there (see that skill's Step 6a).

Refer to the build-state-change skill for the full command handler structure.

### Storyline-derived tests

> **Note beats**: an entry with `type: STORYLINE_NOTE` is a note the board author placed in the walkthrough — its `description` is markdown context (an assumption, an external condition, a time gap), and its `id` is not a board node. Read it as background for the beats around it, but it is never a step: skip it when looking for COMMAND/EVENT/READMODEL beats or judging which beats are adjacent, and never turn it into test setup or an assertion on its own.

If `storylines[]` includes a beat sequence running through this automation's trigger event → this slice's command, the command-handler test for that segment is already covered by build-state-change's own "Storyline-derived tests" step — it runs as part of following that skill above. This skill has no separate reactor-test format: the processor's event-to-command field mapping is exercised only indirectly, through that command-handler test, never by a dedicated `processor.test.ts`.

---

## Step 3 — Ensure the trigger event type exists

The trigger event must be defined in `[Context]Events.ts`. If it belongs to a different context, import it from that context's events file.

If the trigger event is missing from the union type, add it:

```typescript
// in {TriggerContext}Events.ts
export type {TriggerEventName} = Event<
  '{TriggerEventName}',
  {
    // fields the processor will use to construct the command
  },
  CommonMeta
>;

export type {TriggerContext}Events = /* existing */ | {TriggerEventName};
```

---

## Step 4 — Create `processor.ts`

File: `src/slices/{context}/{SliceName}/processor.ts`

The file exports the reactor's **options**, not a started reactor. `src/common/processors.ts` creates the reactor
inside a handler, because Workers forbid generating random values (a reactor's instance id) at module load, and
it gives the reactor the event store's D1 driver.

```typescript
import type { SQLiteReactorOptions } from '@event-driven-io/emmett-sqlite';
import type { {TriggerEventName} } from '../{TriggerContext}Events';
import { handle{SliceName}, type {SliceName}Command } from './{SliceName}Command';

export const processor: SQLiteReactorOptions<{TriggerEventName}> = {
  processorId: '{slicename}-automation',
  canHandle: ['{TriggerEventName}'],
  eachMessage: async (message) => {
    const command: {SliceName}Command = {
      type: '{SliceName}',
      data: {
        // map fields from message.data to the command's data shape, per slice.json
      },
      metadata: {
        correlation_id: message.metadata.correlation_id,
        causation_id: message.metadata.messageId,
      },
    };

    await handle{SliceName}(message.data.{streamIdField}, command);
  },
};
```

### Key decisions when filling in the template

**`processorId`** — unique kebab-case string identifying this processor; its checkpoint is stored under it. Use format
`{slicename}-automation` (e.g. `archive-item-automation`). Never reuse ids between processors, and never rename one
that already ran: a new id starts again from the first event.

**`canHandle`** — must list only the exact event type string(s) this reactor listens to.

**Stream id** — the first argument of `handle{SliceName}` is the stream the command's events go to. Take it from the
trigger event's data per slice.json (usually the aggregate id the command is about).

**Metadata mapping:**
- `correlation_id` → the trigger message's `metadata.correlation_id`, so the whole chain shares one correlation id
- `causation_id` → the trigger message's `metadata.messageId` (the event that caused this command)

**Errors** — do not catch errors in `eachMessage`; let them propagate. The processor then stops without storing its
checkpoint for that message: the next run (cron or `/_system/processors`) retries it, and this processor's later
messages wait behind it. The run logs `Processor failed` with the processor id and
message, and `/_system/processors` answers `500` naming them — fix the cause and the next run catches up.

A message that can never succeed blocks its processor until the code changes. So a business rule that rejects the
command (`EmmettError` with 409) on every retry must not be reached: when the trigger event already shows the command
would be rejected, skip the message (`return`) instead, and record why as a code comment.

---

## Step 5 — Register the processor

Add the slice to `src/common/slices.ts` — one import and one entry, nothing else in the file changes:

```typescript
import { processor as {SliceName}Processor } from '../slices/{context}/{SliceName}/processor';

export const sliceProcessors: SQLiteReactorOptions<any>[] = [
  // ... existing processors ...
  {SliceName}Processor,
];
```

Run it locally once the Worker is running (`npm run dev`):

```bash
curl -X POST http://localhost:8787/_system/processors -H "Authorization: Bearer <MIGRATION_TOKEN from .dev.vars>"
```

`204` means every processor has caught up. Then check the command's effect (its events, or a read model fed by them).

---

## Processor patterns reference

### Single trigger event → single command (standard)

```typescript
eachMessage: async (message) => {
  await handleMyCommand(message.data.id, {
    type: 'MyCommand',
    data: { id: message.data.id },
    metadata: {
      correlation_id: message.metadata.correlation_id,
      causation_id: message.metadata.messageId,
    },
  });
},
```

### Conditional processing (skip if condition not met)

Only when slice.json (`description`, `comments`, specifications) states the condition — never invent one.

```typescript
eachMessage: async (message) => {
  if (!message.data.someField) return; // condition from slice.json
  // proceed normally
},
```

### Multiple commands from one trigger

```typescript
eachMessage: async (message) => {
  await handleFirstCommand(message.data.id, firstCommand);
  await handleSecondCommand(message.data.id, secondCommand);
},
```

Both commands must be idempotent: a retry after the second fails runs the first again.

---

## Files to create / modify

```
src/slices/{context}/{SliceName}/
├── {SliceName}Command.ts    ← command handler (decide/evolve/handle) — see build-state-change
├── {SliceName}.test.ts      ← DeciderSpecification tests — see build-state-change
└── processor.ts             ← reactor options

src/common/
└── slices.ts                ← register the processor in sliceProcessors
```

---

## Checklist

- [ ] `processorId` is unique across all processors in the codebase (grep to verify)
- [ ] `processor.ts` exports reactor options (`SQLiteReactorOptions`), not a reactor created at module load
- [ ] `canHandle` matches the exact event type string from `{Context}Events.ts`
- [ ] The processor is registered in `src/common/slices.ts` (`sliceProcessors`)
- [ ] No `routes.ts` created (automations are not exposed via HTTP)
- [ ] The command is idempotent, and a test covers firing it twice (`thenNothingHappened()`)
- [ ] Every processor in `processors[]` has a corresponding `processor.ts` implementation
- [ ] Command data fields map exclusively from fields available on the trigger event per slice.json — no invented mappings
- [ ] No filtering conditions were invented — all conditions come from slice.json `description` or `comments`
- [ ] No field names were assumed or guessed — if a field is not in slice.json, it is not in the code
- [ ] If `storylines[]` is present, its command-handler segment was covered via build-state-change's storyline-derived tests (no separate reactor test needed)
- [ ] No `routes.ts`, therefore no `@openapi` block — any todo-list read-model query endpoint is documented by build-state-view instead
