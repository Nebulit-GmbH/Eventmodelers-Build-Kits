---
name: build-state-change
description: Implement a write slice in Rattle with a PROOF - the decision function is plain Rattle with an ensures contract against an AnTT spec derived from the GWT scenarios, proved by the compiler; the handler, projection and scenario tests are Rust dialect.
---

# Build State Change Slice

> Before doing anything else, read the slice definition from `.slices/{Context}/{slicename}/slice.json`.
> This file is the **source of truth** for all fields, events, and metadata — never invent
> fields not defined there. Keep this line verbatim; it applies to every stack.

---

## What a State Change Slice is

A command is decided against facts projected from the event history. In this stack the **decision is proved**: `src/slices/{context}/{slicename}.rt` holds one `#[total]` function with an `ensures` contract, tied to a definition in `specs/Lib.antt` that encodes the slice's rules; `{slicename}_flow.rs` holds the projection, the handler and the scenario tests.

**Before writing any code**, read the Rattle skills of the checkout the project points at (`MODULE.bazel` `path`, then `../skills/rattle/SKILL.md` and `../skills/antt/SKILL.md`) and the worked pilot in `references/pilot/` of this skill. The pilot has not been through the compiler; where the compiler disagrees with it, the compiler wins and the pilot gets corrected (`npx @eventmodelers/cli learn`).

## Step 1 — Read the slice.json

From the slice definition, extract:
- **sliceName** — the slice title
- **context** — the bounded context
- **commands[]** — list of commands with their data fields
- **events[]** — list of events emitted by each command
- **specifications[]** — test scenarios (given/when/then)

> **Slice documentation**: the slice's own `description` (slice.json, top level — markdown with the general rules and information about the slice) states what the slice covers and which rules apply. Read it before building; its rules, defaults and constraints are requirements like the specifications (never override them, never invent beyond them), and an `## Implementation Guidelines` section in it is to be followed. Absent when the slice has none.

> **Business rules**: slice.json may carry a top-level `businessRules` (markdown) — the slice's *general* business rules. They are context only: the GWT `specifications[]` are the concrete, stronger source, so derive behaviour and tests from the scenarios. Read the rules first to understand the intent; where a scenario contradicts a rule, follow the scenario and flag the gap (comment or progress note) instead of silently resolving it. A rule no scenario illustrates is a gap too: note it, don't invent behaviour.

> **Chapter info**: if `chapters.json` exists in the context folder (next to `index.json`, the parent of the slice's folder), read it too. Take the entry whose `id` equals the slice's `chapterId`: its `description` (markdown on what the chapter covers) and, for the lane the slice's elements sit in (match their `lane` / `aggregate` to a lane `label`), that lane's `description`. They carry the same weight as the slice documentation — rules, defaults and constraints are requirements, an `## Implementation Guidelines` section is to be followed — and where they conflict with the slice's own `description`, the slice wins. Skip silently when the file, the entry or the descriptions are absent.
> **Comments & description**: each element carries a `comments: string[]` array (board comments) and a `description` field — use them as implementation hints, and resolve consumed comments via `POST <BASE_URL>/api/org/<ORG_ID>/boards/<BOARD_ID>/nodes/<nodeId>/comments/<commentId>/resolve`.

---

## Step 2 — Implement (spec first)

1. **Events**: add missing variants to `Event` in `src/events.rs` (Rust dialect), fields exactly as in slice.json. Id fields are `u64` for now (String ids are not provable yet); if the model has a String id, map it to `u64` in the flow layer and record the assumption in a comment.
2. **Facts**: from `specifications[]`, list the facts the outcome branches on (e.g. "customer already registered"). Each fact becomes a projected primitive list/flag in `{slicename}_flow.rs` (`Vec<u64>`, `bool`, ...). Only facts the scenarios use.
3. **Spec** in `specs/Lib.antt` (AnTT, `abbrev pub`): `{slicename}_decide` = the rules as a function of the facts. Every scenario must follow from it by computation; write it so that each `given`/`then` pair is one case. Reuse existing spec helpers (e.g. `contains`) instead of redefining them.
4. **Decision** `src/slices/{context}/{slicename}.rt`: `#[total] pub fn decide_{slicename}(facts…, cmd fields…) -> Option<…>` (or a plain value) with `ensures { result ≡ specs.{slicename}_decide … }`. Use `for` loops and plain `match`/`if` only — no iterator chains, closures or `unsafe`.
5. **Proof loop**: `./scripts/verify.sh decide_{slicename}`. Give every loop its invariant (`proofs/Invariants.antt`) first, then answer only the goals the default tactic leaves (`proofs/Lib.antt`), copying the printed names. Expect ~20 runs.
6. **Flow** `{slicename}_flow.rs`: projection(s) of events into the facts, `handle(&mut EventStore, Command) -> Result<(), String>` calling the decision, and one `#[test]` per `specifications[]` entry (given → append events, when → `handle`, then → assert store/err). Copy the shape of `references/pilot/`.
7. **Register**: `pub mod {slicename}; pub mod {slicename}_flow;` in `src/slices/{context}/mod.rs` (and the context in `src/slices/mod.rs`).

### Hard rules

- **Never** get a build through by weakening an `ensures`, strengthening a `requires`, adding `proved = False` / `unproved` / `axioms`, or by dropping the contract. If a goal will not close after a serious effort, **do not commit**: leave the slice unproved on disk only if it compiles as a draft, and invoke `/request-feedback` naming the function, the open goal and why it is stuck (slice → `Blocked`).
- A contract can be too weak and still prove. After it passes, break the body on purpose (e.g. flip the comparison), check `./scripts/build.sh` refuses it, and revert.
- The contract must cover every `then` of every scenario: both the Ok/None cases and the emitted payload.
- State plainly in the final message what is proved (the decision vs. the spec) and what is only tested (projection, handler, events).

## Quality gate

Run from the project root, in this order:

1. `./scripts/build.sh` — the gate: builds the whole crate and checks **every proof**. Exit 0 or the slice is not done.
2. `./scripts/test.sh {context}::{slicename}` — this slice's `#[test]`s only.

If the toolchain itself is unavailable (no compiler image/`RATTLE_HOME`), that is not a failure: follow step 6a in `CLAUDE.md` — finish, set `Done`, state it is unverified.

Toolchain missing (no Rattle checkout, not x86-64 Linux)? Say so: the slice is then unproved and must not be reported `Done`. Do not edit the build files to work around it.

## UI Contract

**Only when handover is on** (the task's `Handover: on` line, else `"handover": true` in `.eventmodelers/config.json`; with it off, skip this section): once the command endpoint is built, invoke the `ui-contract` skill (write contract, `POST`): it publishes the contract
as the `## UI Contract` section of the slice's feedback-lane markdown node, which the slice export then carries in `slice.json` `notes[]`. Do not restate the format here — the skill owns it.

**Source for this stack:** Rattle has no HTTP layer, so there is no endpoint to describe. When handover is on, derive the contract from the slice's public Rust API instead: the command struct's fields (write) or the read model's row struct and query function (read), with types mapped to the contract's JSON types. Note in the contract that it is an in-process API, not a network endpoint.
