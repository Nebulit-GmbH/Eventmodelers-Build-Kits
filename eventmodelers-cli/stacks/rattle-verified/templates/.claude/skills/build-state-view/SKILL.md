---
name: build-state-view
description: "Implement a read slice in Rattle (Rust dialect): a read-model row struct, a pure project function folding the event history into rows, a query function, and one #[test] per GWT scenario. In the verified stack this slice type is tested only, not proved."
---

# Build State View Slice

> Before doing anything else, read the slice definition from `.slices/{Context}/{slicename}/slice.json`.
> This file is the **source of truth** for all fields, events, and metadata — never invent
> fields not defined there. Keep this line verbatim; it applies to every stack.

---

> **Not proved.** In this stack only state-change decisions carry contracts. This slice is plain Rust dialect (`.rs`, no contracts, no AnTT) and is checked by its `#[test]`s. Say so in the final message; never claim it is verified.

## What a State View Slice is

A read model is a pure fold of the event history. There is no database and no subscription: **`project(&[Event]) -> Vec<Row>`** recomputes it from the store on demand, and a query function filters the result. Everything lives in one file, `src/slices/{context}/{slicename}_flow.rs`.

## Step 1 — Read the slice.json

From the slice definition, extract:
- **sliceName** — the slice title
- **context** — the bounded context
- **projections[]** / **queries[]** — the read model(s) this slice serves
- **specifications[]** — test scenarios (given/when/then)

> **Slice documentation**: the slice's own `description` (slice.json, top level — markdown with the general rules and information about the slice) states what the slice covers and which rules apply. Read it before building; its rules, defaults and constraints are requirements like the specifications (never override them, never invent beyond them), and an `## Implementation Guidelines` section in it is to be followed. Absent when the slice has none.

> **Business rules**: slice.json may carry a top-level `businessRules` (markdown) — the slice's *general* business rules. They are context only: the GWT `specifications[]` are the concrete, stronger source, so derive behaviour and tests from the scenarios. Read the rules first to understand the intent; where a scenario contradicts a rule, follow the scenario and flag the gap (comment or progress note) instead of silently resolving it. A rule no scenario illustrates is a gap too: note it, don't invent behaviour.

> **Chapter info**: if `chapters.json` exists in the context folder (next to `index.json`, the parent of the slice's folder), read it too. Take the entry whose `id` equals the slice's `chapterId`: its `description` (markdown on what the chapter covers) and, for the lane the slice's elements sit in (match their `lane` / `aggregate` to a lane `label`), that lane's `description`. They carry the same weight as the slice documentation — rules, defaults and constraints are requirements, an `## Implementation Guidelines` section is to be followed — and where they conflict with the slice's own `description`, the slice wins. Skip silently when the file, the entry or the descriptions are absent.
> **Comments & description**: each element carries a `comments: string[]` array (board comments) and a `description` field — use them as implementation hints, and resolve consumed comments via `POST <BASE_URL>/api/org/<ORG_ID>/boards/<BOARD_ID>/nodes/<nodeId>/comments/<commentId>/resolve`.

---

## Step 2 — Implement

**2a.** Events the projection reads must already exist in `src/events.rs` (they come from state-change slices). If one is missing, add the variant exactly as slice.json's `events[]` defines it — never invent fields.

**2b. Slice file** `src/slices/{context}/{slicename}_flow.rs`:

```rust
use crate::events::Event;

#[derive(Clone, Debug, PartialEq)]
pub struct CustomerRow {
    pub customer_id: String,
    pub email: String,
}

pub fn project(history: &[Event]) -> Vec<CustomerRow> {
    let mut rows: Vec<CustomerRow> = Vec::new();
    for e in history {
        match e {
            Event::CustomerRegistered { customer_id, email } => {
                rows.push(CustomerRow { customer_id: customer_id.clone(), email: email.clone() });
            }
            _ => {}
        }
    }
    rows
}

// One query function per `queries[]` entry, filtering on its parameters.
pub fn by_customer_id(history: &[Event], customer_id: &str) -> Option<CustomerRow> {
    for row in project(history) {
        if row.customer_id == customer_id {
            return Some(row);
        }
    }
    None
}
```

Row fields = the read model's `fields[]` in order, nothing more. Update-in-place events (status changes, renames) find the row by its id field and overwrite the changed fields.

**2c. Register** `pub mod {slicename}_flow;` in `src/slices/{context}/mod.rs` (create the context module first if new).

**2d. Tests** — one `#[test]` per `specifications[]` entry: `given` events → `project(&history)` (or the query), `then` rows → `assert_eq!`. Empty read model = `assert!(rows.is_empty())`.

## Quality gate

1. `./scripts/build.sh` — builds the crate and checks all proofs (this slice adds none; it must not break existing ones).
2. `./scripts/test.sh {context}::{slicename}` — this slice's tests only.

If the toolchain itself is unavailable (no compiler image/`RATTLE_HOME`), that is not a failure: follow step 6a in `CLAUDE.md` — finish, set `Done`, state it is unverified.

## UI Contract

**Only when handover is on** (the task's `Handover: on` line, else `"handover": true` in `.eventmodelers/config.json`; with it off, skip this section): once the read endpoint is built, invoke the `ui-contract` skill (read contract, `GET`): it publishes the contract
as the `## UI Contract` section of the slice's feedback-lane markdown node, which the slice export then carries in `slice.json` `notes[]`. Do not restate the format here — the skill owns it.

**Source for this stack:** Rattle has no HTTP layer, so there is no endpoint to describe. When handover is on, derive the contract from the slice's public Rust API instead: the command struct's fields (write) or the read model's row struct and query function (read), with types mapped to the contract's JSON types. Note in the contract that it is an in-process API, not a network endpoint.
