---
name: build-state-change
description: Implement a write slice in Rattle (Rust dialect): a command struct, a pure decide function over the replayed event history, a handler that appends to the in-memory EventStore, and one #[test] per GWT scenario.
---

# Build State Change Slice

> Before doing anything else, read the slice definition from `.slices/{Context}/{slicename}/slice.json`.
> This file is the **source of truth** for all fields, events, and metadata — never invent
> fields not defined there. Keep this line verbatim; it applies to every stack.

---

## What a State Change Slice is

A command is validated against the events already in the store and, if the business rules hold, produces new events. In this stack that is **one file**, `src/slices/{context}/{slicename}.rs`, with a command struct, a pure `decide` function, a `handle` function that is the only thing touching the `EventStore`, and the scenario tests.

## Step 1 — Read the slice.json

From the slice definition, extract:
- **sliceName** — the slice title
- **context** — the bounded context
- **commands[]** — list of commands with their data fields
- **events[]** — list of events emitted by each command
- **specifications[]** — test scenarios (given/when/then)

> **Slice documentation**: the slice's own `description` (slice.json, top level — markdown with the general rules and information about the slice) states what the slice covers and which rules apply. Read it before building; its rules, defaults and constraints are requirements like the specifications (never override them, never invent beyond them), and an `## Implementation Guidelines` section in it is to be followed. Absent when the slice has none.

> **Chapter info**: if `chapters.json` exists in the context folder (next to `index.json`, the parent of the slice's folder), read it too. Take the entry whose `id` equals the slice's `chapterId`: its `description` (markdown on what the chapter covers) and, for the lane the slice's elements sit in (match their `lane` / `aggregate` to a lane `label`), that lane's `description`. They carry the same weight as the slice documentation — rules, defaults and constraints are requirements, an `## Implementation Guidelines` section is to be followed — and where they conflict with the slice's own `description`, the slice wins. Skip silently when the file, the entry or the descriptions are absent.
> **Comments & description**: each element carries a `comments: string[]` array (board comments) and a `description` field — use them as implementation hints, and resolve consumed comments via `POST <BASE_URL>/api/org/<ORG_ID>/boards/<BOARD_ID>/nodes/<nodeId>/comments/<commentId>/resolve`.

---

## Step 2 — Implement

**2a. Events.** For every `events[]` entry, check `src/events.rs`; add a variant to the `Event` enum only if it is missing (name = event title in PascalCase, fields = `fields[]` in order, same names in snake_case). Never duplicate a variant and never add fields slice.json does not define. Field types: `String`, `u64`, `i64`, `bool`, `f64` — pick from the field's `type`/example; `idAttribute` fields stay `String` ids.

**2b. Slice file** `src/slices/{context}/{slicename}.rs`:

```rust
use crate::events::Event;
use crate::eventstore::EventStore;

pub struct RegisterCustomer {
    pub customer_id: String, // idAttribute
    pub email: String,
}

// Pure: fold the history into the facts the scenarios branch on, then decide.
pub fn decide(history: &[Event], cmd: &RegisterCustomer) -> Result<Vec<Event>, String> {
    let mut registered = false;
    for e in history {
        match e {
            Event::CustomerRegistered { customer_id, .. } if *customer_id == cmd.customer_id => {
                registered = true;
            }
            _ => {}
        }
    }
    if registered {
        return Err("customer already registered".to_string());
    }
    Ok(vec![Event::CustomerRegistered {
        customer_id: cmd.customer_id.clone(),
        email: cmd.email.clone(),
    }])
}

pub fn handle(store: &mut EventStore, cmd: RegisterCustomer) -> Result<(), String> {
    let new_events = decide(store.all(), &cmd)?;
    store.append(new_events);
    Ok(())
}
```

Derive the folded facts (the booleans/values in `decide`) from this slice's `specifications[]`: each `given` that a scenario's outcome depends on is one fact. Only consider events that share the command's `idAttribute` value(s). A scenario whose `then` is an error → `Err(<message>)` (use the scenario's error text when it has one, else a short sentence); one whose `then` lists events → `Ok(vec![...])` with exactly those events.

**2c. Register** the module: `pub mod {slicename};` in `src/slices/{context}/mod.rs` (create the file and add `pub mod {context};` to `src/slices/mod.rs` for a new context).

**2d. Tests** — one `#[test]` per `specifications[]` entry, named after its title in snake_case, in the same file:

```rust
#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rejects_duplicate_registration() {
        let history = vec![Event::CustomerRegistered { customer_id: "c1".to_string(), email: "a@b.c".to_string() }];
        let result = decide(&history, &RegisterCustomer { customer_id: "c1".to_string(), email: "a@b.c".to_string() });
        assert!(result.is_err());
    }
}
```

`given` → `history`, `when` → the command, `then` → `assert_eq!(result, Ok(vec![...]))` or `assert!(result.is_err())`. Add the storyline beats (`storylines[]`, when present) as extra tests that run `handle` end-to-end against a fresh `EventStore`.

Assumptions (unclear field type, missing example) go in one-line `//` comments in the slice file.

## Quality gate

Run from the project root, in this order:

1. `./scripts/build.sh` — unproved build of the whole crate (needs `RATTLE_HOME`, see the project README).
2. `./scripts/test.sh {context}::{slicename}` — only this slice's `#[test]`s, never the full suite.

Both must pass before committing. Rattle is a research preview: if the toolchain itself is missing (no `RATTLE_HOME`, not x86-64 Linux), say so plainly — do not claim the slice is verified, and do not change the build files to work around it.

## UI Contract

**Only when handover is on** (the task's `Handover: on` line, else `"handover": true` in `.eventmodelers/config.json`; with it off, skip this section): once the command endpoint is built, invoke the `ui-contract` skill (write contract, `POST`): it publishes the contract
as the `## UI Contract` section of the slice's feedback-lane markdown node, which the slice export then carries in `slice.json` `notes[]`. Do not restate the format here — the skill owns it.

**Source for this stack:** Rattle has no HTTP layer, so there is no endpoint to describe. When handover is on, derive the contract from the slice's public Rust API instead: the command struct's fields (write) or the read model's row struct and query function (read), with types mapped to the contract's JSON types. Note in the contract that it is an in-process API, not a network endpoint.
