---
name: build-automation
description: "Implement an automation slice in Rattle (Rust dialect): a pure react function that derives the commands to issue from the event history (todo-list style, idempotent), dispatches them through the existing command handlers, and one #[test] per GWT scenario. In the verified stack this slice type is tested only, not proved."
---

# Build Automation Slice

> Before doing anything else, read the slice definition from `.slices/{Context}/{slicename}/slice.json`.
> This file is the **source of truth** for all fields, events, and metadata — never invent
> fields not defined there. Keep this line verbatim; it applies to every stack.

---

> **Not proved.** In this stack only state-change decisions carry contracts. This slice is plain Rust dialect (`.rs`, no contracts, no AnTT) and is checked by its `#[test]`s. Say so in the final message; never claim it is verified.

## What an Automation Slice is

An automation reacts to events by issuing a command. With no subscriptions or background threads in this stack, it is a **todo-list function**: `pending(&[Event]) -> Vec<Command>` derives which commands are still outstanding from the history alone, and `run(&mut EventStore) -> usize` executes them through the command's `handle` and returns how many it issued. Calling `run` again after it finished must do nothing (idempotence comes from the todo list, not from remembered state). One file, `src/slices/{context}/{slicename}_flow.rs`.

## Step 1 — Read the slice.json

From the slice definition, extract:
- **sliceName** — the slice title
- **context** — the bounded context
- **processors[]** — the reactions this slice implements
- **specifications[]** — test scenarios (given/when/then)

> **Slice documentation**: the slice's own `description` (slice.json, top level — markdown with the general rules and information about the slice) states what the slice covers and which rules apply. Read it before building; its rules, defaults and constraints are requirements like the specifications (never override them, never invent beyond them), and an `## Implementation Guidelines` section in it is to be followed. Absent when the slice has none.

> **Business rules**: slice.json may carry a top-level `businessRules` (markdown) — the slice's *general* business rules. They are context only: the GWT `specifications[]` are the concrete, stronger source, so derive behaviour and tests from the scenarios. Read the rules first to understand the intent; where a scenario contradicts a rule, follow the scenario and flag the gap (comment or progress note) instead of silently resolving it. A rule no scenario illustrates is a gap too: note it, don't invent behaviour.

> **Chapter info**: if `chapters.json` exists in the context folder (next to `index.json`, the parent of the slice's folder), read it too. Take the entry whose `id` equals the slice's `chapterId`: its `description` (markdown on what the chapter covers) and, for the lane the slice's elements sit in (match their `lane` / `aggregate` to a lane `label`), that lane's `description`. They carry the same weight as the slice documentation — rules, defaults and constraints are requirements, an `## Implementation Guidelines` section is to be followed — and where they conflict with the slice's own `description`, the slice wins. Skip silently when the file, the entry or the descriptions are absent.
> **Comments & description**: each element carries a `comments: string[]` array (board comments) and a `description` field — use them as implementation hints, and resolve consumed comments via `POST <BASE_URL>/api/org/<ORG_ID>/boards/<BOARD_ID>/nodes/<nodeId>/comments/<commentId>/resolve`.

---

## Step 2 — Implement

The command the automation issues belongs to a state-change slice (`processors[]` / the command in slice.json names it). **Reuse that slice's `handle`** (`use crate::slices::{context}::{other_slice}`) — never re-implement its rules. If that slice does not exist yet, build it first with `/build-state-change` rules (decision `.rt` + `_flow.rs`), in its own files.

```rust
use crate::events::Event;
use crate::eventstore::EventStore;
use crate::slices::orders::send_confirmation_flow::{self, SendConfirmation};

// Triggering events with no matching "done" event yet.
pub fn pending(history: &[Event]) -> Vec<SendConfirmation> {
    let mut todo: Vec<SendConfirmation> = Vec::new();
    for e in history {
        if let Event::OrderPlaced { order_id, email } = e {
            let mut done = false;
            for other in history {
                if let Event::ConfirmationSent { order_id: sent, .. } = other {
                    if sent == order_id {
                        done = true;
                    }
                }
            }
            if !done {
                todo.push(SendConfirmation { order_id: order_id.clone(), email: email.clone() });
            }
        }
    }
    todo
}

pub fn run(store: &mut EventStore) -> usize {
    let todo = pending(store.all());
    let mut issued = 0;
    for cmd in todo {
        if send_confirmation_flow::handle(store, cmd).is_ok() {
            issued += 1;
        }
    }
    issued
}
```

- The "done" test must be the event the issued command produces, matched on the correlating id — that is what makes `run` idempotent.
- Side effects outside the store (mail, HTTP) cannot be done in this stack: the automation's job ends at appending the resulting event. State that limit in a one-line comment where the real side effect would go.
- Register `pub mod {slicename}_flow;` in `src/slices/{context}/mod.rs`.

**Tests** — one `#[test]` per `specifications[]` entry: `given` events appended to a fresh `EventStore`, call `run`, assert the store's new events (`store.all()`), plus one test that a second `run` returns `0`.

## Quality gate

Run from the project root, in this order:

1. `./scripts/build.sh` — unproved build of the whole crate (needs `RATTLE_HOME`, see the project README).
2. `./scripts/test.sh {context}::{slicename}` — only this slice's `#[test]`s, never the full suite.

Both must pass before committing. Rattle is a research preview: if the toolchain itself is missing (no `RATTLE_HOME`, no compiler image, not x86-64 Linux), that is not a failure — finish and set the slice `Done` per step 6a in `CLAUDE.md`, say plainly it is unverified, and do not change the build files to work around it.
