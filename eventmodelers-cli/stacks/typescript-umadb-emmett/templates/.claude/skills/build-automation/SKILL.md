---
name: build-automation
description: Implements an emmett automation slice (UmaDB projector-based reactor + command handler) from a slice.json definition
---

# Build Automation Slice

> Before doing anything else, read the slice definition from `.slices/{Context}/{slicename}/slice.json`. This file is the **source of truth** for which trigger event drives the automation and what command it fires.

---

## What an Automation Slice is

An automation slice reacts to events from the event store and fires a command in response. It replaces the old CRON + TODO-list pattern with an event-driven **reactor**.

Architecture:

```
Event Store
    │  (TriggerEvent emitted by another slice)
    ▼
processor.ts   ← reactor — listens, maps, fires command
    │
    ▼
{SliceName}Command.ts   ← command handler (decide/evolve)
    │
    ▼
Event Store   ← new events appended
```

An automation slice is a **state-change slice with a reactor**. Always build the command handler first, then wire the processor.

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
- **businessRules** (optional) — the slice's general business rules (markdown). They are general context only: the GWT `specifications[]` are the concrete, stronger source, so derive behaviour and tests from them. Read the rules first to understand the intent; where a scenario contradicts a rule, follow the scenario and flag the gap (a code comment, or a `learn` entry if it is reusable) instead of silently resolving it. A rule that no scenario illustrates is a gap too: note it, don't invent behaviour.
- **storylines[]** (optional) — present only when the board author built an explicit walkthrough for this flow; most slices have none. See the note at the end of Step 2.
> **Slice documentation**: the slice's own `description` (slice.json, top level — markdown with the general rules and information about the slice) states what the slice covers and which rules apply. Read it before building; its rules, defaults and constraints are requirements like the specifications (never override them, never invent beyond them), and an `## Implementation Guidelines` section in it is to be followed. Absent when the slice has none.

> **Chapter info**: if `chapters.json` exists in the context folder (next to `index.json`, the parent of the slice's folder), read it too. Take the entry whose `id` equals the slice's `chapterId`: its `description` (markdown on what the chapter covers) and, for the lane the slice's elements sit in (match their `lane` / `aggregate` to a lane `label`), that lane's `description`. They carry the same weight as the slice documentation — rules, defaults and constraints are requirements, an `## Implementation Guidelines` section is to be followed — and where they conflict with the slice's own `description`, the slice wins. Skip silently when the file, the entry or the descriptions are absent.
> **Comments & description**: Each element (commands, events, readmodels, processors, screens, tables) carries a `comments: string[]` array (board comments on that node) and a `description` field. The slice itself also has `comments: string[]`. Use these as implementation hints — pass them as code comments, documentation, or validation logic where they add value. When done, resolve each used comment: `POST <BASE_URL>/api/org/<ORG_ID>/boards/<BOARD_ID>/nodes/<nodeId>/comments/<commentId>/resolve` (get comment IDs first via GET on the same path without the last two segments).


---

## Step 2 — Build the command handler

Follow the **build-state-change** skill to create:
- `{SliceName}Command.ts` (Command type, evolve, decide, handle{SliceName})
- `{SliceName}.test.ts` (DeciderSpecification tests)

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
export type {TriggerEventName} = Event<'{TriggerEventName}', {
    id: string;
    // fields the processor will use to construct the command
}, CommonMeta>;

export type {TriggerContext}Events = /* existing */ | {TriggerEventName};
```

---

## Step 4 — Create `processor.ts`

File: `src/slices/{context}/{SliceName}/processor.ts`

The processor is an UmaDB consumer with one **projector** (`@umadb/emmett`). It subscribes to the trigger event type, and its checkpoint is stored in UmaDB (`TrackingInfo`, keyed by `processorId`), so it resumes after a restart exactly where it stopped — delivery is **at-least-once**.

```typescript
import {umaDbEventStoreConsumer, type UmaDbEventStore} from '@umadb/emmett';
import {type {TriggerEventName}} from '../{TriggerContext}Events';
import {{SliceName}Command, handle{SliceName}} from './{SliceName}Command';
import {storeDlqMessage} from '../../../common/processorDlq';

const PROCESSOR_ID = '{unique-kebab-case-processor-id}';

let _consumer: ReturnType<typeof umaDbEventStoreConsumer> | null = null;

export const processor = {
    start: async (eventStore: UmaDbEventStore) => {
        _consumer = umaDbEventStoreConsumer({eventStore});

        _consumer.projector<{TriggerEventName}>({
            processorId: PROCESSOR_ID,
            query: {items: [{types: ['{TriggerEventName}']}]},
            startFrom: 'start',   // only used on the very first run, before a checkpoint exists
            eachMessage: async (message) => {
                try {
                    console.log(`Processing ${message.type} for ${message.data.id}`);

                    const command: {SliceName}Command = {
                        type: '{SliceName}',
                        data: {
                            id: message.data.id,
                            // map fields from message.data to the command's data shape
                        },
                        metadata: {
                            correlation_id: message.data.id,
                            causation_id: message.metadata?.correlation_id,
                        },
                    };

                    await handle{SliceName}(message.data.id, command);
                } catch (err) {
                    console.error(`${PROCESSOR_ID}: failed to process message`, message.data, err);
                    await storeDlqMessage(PROCESSOR_ID, message, err);
                }
            },
        });

        // resolves only when the consumer is stopped
        _consumer.start().catch(err =>
            console.error(`${PROCESSOR_ID} consumer error:`, err),
        );
    },

    stop: async () => {
        await _consumer?.stop();
    },
};
```

### Key decisions when filling in the template

**`PROCESSOR_ID`** — unique kebab-case string identifying this processor across restarts; it is also the UmaDB checkpoint key. Use format: `{slicename}-automation` (e.g. `assign-user-to-organization-automation`). Never reuse IDs between processors, and never rename one after it ran (it would start again from `startFrom`).

**`query`** — must list only the exact event type string(s) this processor listens to. An empty `types` array matches **every** event — never leave it empty.

**`startFrom`** — `'start'` replays all historical trigger events on first run; use `'end'` only when the slice explicitly says to ignore history.

**Idempotency** — at-least-once means the same trigger event can be delivered again (crash between handling and checkpointing). The command's `decide` must be idempotent (see the checklist).

**Metadata mapping:**
- `correlation_id` in the command → pass the trigger message's `id` (aggregate identifier)
- `causation_id` in the command → pass the trigger message's `metadata?.correlation_id`

**DLQ** — always wrap `eachMessage` in try/catch and call `storeDlqMessage` on failure. **An exception that escapes `eachMessage` terminates the consumer** (the processor stops processing until the server restarts). Failed messages are not retried automatically; the DLQ record (an event in stream `processor-dlq-{PROCESSOR_ID}`) allows manual reprocessing.

---

## Step 5 — Processor registration

Nothing to register by hand: `server.ts` imports every `src/slices/**/processor*.ts` that exports `processor`, calls `processor.start(eventStore)` on boot and `processor.stop()` on shutdown, passing the single shared `UmaDbEventStore`. Do not edit `server.ts` and do not create a second event store.

---

## Processor patterns reference

### Single trigger event → single command (standard)

```typescript
eachMessage: async (message) => {
    const command: MyCommand = {
        type: 'MyCommand',
        data: {id: message.data.id},
        metadata: {
            correlation_id: message.data.id,
            causation_id: message.metadata?.correlation_id,
        },
    };
    await handleMyCommand(message.data.id, command);
},
```

### Conditional processing (skip if condition not met)

```typescript
eachMessage: async (message) => {
    if (!message.data.someField) {
        console.log(`Skipping — someField not set for ${message.data.id}`);
        return;
    }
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

---

## Files to create / modify

```
src/slices/{context}/{SliceName}/
├── {SliceName}Command.ts    ← command handler (decide/evolve/handle) — see build-state-change
├── {SliceName}.test.ts      ← DeciderSpecification tests — see build-state-change
└── processor.ts             ← projector-based reactor (start/stop)
```

---

## Checklist

- [ ] `PROCESSOR_ID` is unique across all processors in the codebase (grep to verify)
- [ ] `query` lists exactly the trigger event type(s) — never an empty `types` array
- [ ] `eachMessage` is wrapped in try/catch with `storeDlqMessage` fallback — nothing escapes it
- [ ] `processor` is exported with `start(eventStore)` / `stop()` (picked up by `server.ts` automatically)
- [ ] No `routes.ts` created (automations are not exposed via HTTP)
- [ ] Command handler tests cover idempotency (what happens if the command fires twice — at-least-once delivery)
- [ ] Every processor in `processors[]` has a corresponding `processor.ts` implementation
- [ ] Command data fields map exclusively from fields available on the trigger event per slice.json — no invented mappings
- [ ] No filtering conditions were invented — all conditions come from slice.json `description` or `comments`
- [ ] No field names were assumed or guessed — if a field is not in slice.json, it is not in the code
- [ ] If `storylines[]` is present, its command-handler segment was covered via build-state-change's storyline-derived tests (no separate reactor test needed)
- [ ] No `routes.ts`, therefore no `@openapi` block — any todo-list read-model query endpoint is documented by build-state-view instead
