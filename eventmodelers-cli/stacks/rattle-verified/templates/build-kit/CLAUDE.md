# Project Configuration

Read `src/events.rs` to understand the global event structure — one `Event` enum for the whole model.

## File Structure Constraints

- **Strict Path Limitation**: `src/slices/{context}/{slicename}.rt` + `{slicename}_flow.rs` (plus the `mod` registration lines in `src/slices/mod.rs` and `src/slices/{context}/mod.rs`, and new variants in `src/events.rs`). Never touch `src/lib.rt`, `src/eventstore.rs`, `BUILD.bazel`, `MODULE.bazel` or `scripts/` when building a slice. Also in scope for state-change slices: `specs/Lib.antt`, `proofs/Lib.antt`, `proofs/Invariants.antt` (append only, never delete another slice's content).
- **Slice Organization**: Each feature/domain should be organized as a separate slice

## Code Standards

- **Language**: Rattle. State-change decisions are plain Rattle (`.rt`) with `ensures` contracts proved against AnTT specs. Everything else is Rust dialect (`.rs`, no contracts). Read Rattle's own `skills/rattle` and `skills/antt` before writing either.
- **Module System**: Rust modules — `mod`/`pub mod` per context and slice; names are snake_case (`RegisterCustomer` → `register_customer`).
- **Type Safety**: static, Rust-like ownership. Derive `Clone, Debug, PartialEq` on events and read-model rows.

## Development Guidelines

1. Each slice should be self-contained and focused on a specific domain
2. Maintain clear separation of concerns within each slice
3. Decisions are pure functions over `&[Event]`; only the handler touches the `EventStore`. No `unsafe`, no threads, no iterator chains or closures in decisions — plain `for` loops and `match`.

Rattle is a research preview (x86-64 Linux only, no HTTP/DB libraries). There is **no server and no persistence**. **Proofs are the point**: never weaken a contract, never add `proved = False`/`unproved`/`axioms`, never claim a slice is verified unless `./scripts/build.sh` exited 0. A decision that cannot be proved goes to `/request-feedback` (Blocked), not into the repo as unproved code. Only state-change decisions are proved; state views and automations are tests only — say so. Do not add dependencies, a web framework or a database.

At the start of every session, read `.build-kit/AGENTS.md` if it exists to load accumulated project learnings. It is generated from the learnings recorded so far — record a new one with `npx @eventmodelers/cli learn "<one terse line>" --topic <topic>`, never by editing the file.

When working from a queued task, invoke the `update-slice-status` skill with `InProgress` status before doing anything else. When the task request names the slice to build (a run-loop build), the run loop has already set it to `InProgress` and pushes the final status itself — do not call `update-slice-status`; record the outcome with `npx @eventmodelers/cli slice-status <status>`.

## Building a Slice

**CRITICAL: You MUST always use the provided skills to build slices. NEVER implement a slice manually.**
**ALL fields, event names, command names, and business rules MUST come exclusively from slice.json. Do NOT invent, assume, or guess any field or logic not present in the slice definition.**

**Default: make a reasonable assumption and build the slice.** If a detail is unclear or missing (an example value, a field type, a status mapping, a referenced event that isn't modeled yet, ...), pick the most sensible interpretation from `slice.json`, its specifications and the surrounding model, build it, and record each assumption in one line as a code comment. Ambiguity alone is never a reason to stop. **Only if the slice literally cannot be built** — nothing runnable can be produced even with sensible assumptions — invoke `/request-feedback` with the specific question; it posts the question as a comment on the slice and marks it `Blocked`. That must be the absolute exception; a `Blocked` slice should mean "impossible without a human", never "the agent preferred to ask".

When asked to build a slice, always follow this flow:

1. Read the slice definition from `.build-kit/.slices/<context>/<slicename>/slice.json`.
   **If `slice.json` is missing, or has no `commands`, `events`, `readmodels`, `screens` or `processors` (only id/title/status/sliceType/contextName), it is a summary stub, not an empty slice — never conclude "nothing to build" from it.** Run `/load-slice` with the slice's `sliceId` to pull the full definition from the board and re-read `slice.json`. Only a slice that is still empty after that full fetch is genuinely empty.
2. Determine the slice type:
   - **Translation** — `sliceType === "TRANSLATION"` → read `description` and `notes` from slice.json for hints; default to `/build-automation` if nothing else is specified
   - **Automation** — `processors` array is non-empty → invoke `/build-automation`
   - **State-view** — `projections` or `queries` array is non-empty → invoke `/build-state-view`
   - **State-change** — default (has `commands` / `events`) → invoke `/build-state-change`
3. Invoke the matching skill and follow its instructions completely. Do not deviate.
4. **Baseline gate**: run `npx @eventmodelers/cli build-baseline check --scope backend` first and act only on its verdict — `UNCHANGED` means nothing on the board changed since the last recorded build: do not rebuild, just run the slice's tests and finish; `NO_BASELINE`/`UNKNOWN` mean one full field-by-field diff of slice.json against the code; `CHANGED` lists exactly which elements changed, were added or removed — diff and fix only those. After the checks pass and before committing, run `build-baseline record --scope backend`. A screen or UI prompt change never triggers a backend build.
5. **Verify against slice.json**: After the skill completes, check that every command field, event field, and specification in slice.json appears in the implementation. No invented fields — if it is not in slice.json, it must not be in the code. This applies even when the slice was previously `Done` and reappears as `Planned` — never dismiss a mismatch as "already implemented" or harmless drift; diff slice.json against the code field by field and update the code to match every change.
6. Run quality checks (`./scripts/build.sh` (checks all proofs), then `./scripts/test.sh {context}::{slicename}`), then the slice tests only.
6a. **Toolchain missing is not a failure.** This stack is experimental. If `./scripts/build.sh`/`test.sh` cannot run at all because the environment lacks the toolchain (no `RATTLE_HOME`, no `em-rattle-compiler` Docker image, no bazel/rustc, not x86-64 Linux, not a git repo), that is an environment limit, not a defect in the slice: do **not** loop, ask, or leave the slice `Planned`. Once the code matches `slice.json` (step 5), commit it if a repo exists, set the slice status to `Done`, and say plainly in the final message and a one-line code comment that it is **unverified (toolchain unavailable)**. Never claim "verified"/"proved". A check that runs and **fails** is still a real failure — fix it, or Blocked via `/request-feedback` if unprovable.
7. If checks pass (or 6a applies), commit with `feat: [Slice Name]` and set slice status to `Done`. For STATE_VIEW/STATE_CHANGE slices when `handover` is enabled the status to set is `Waiting`, not `Done` — see the `ui-contract` skill, Step 4.

After you are done, automatically run the tests for the slice that was edited.

## Example Slice Structure

```
src/events.rs                          // Event enum (shared, append variants)
src/slices/mod.rs                      // pub mod customers;
src/slices/customers/mod.rs            // pub mod register_customer;
src/slices/customers/register_customer.rt        // decide_… with ensures (proved)
src/slices/customers/register_customer_flow.rs   // projection, handle, #[cfg(test)] mod tests
specs/Lib.antt  proofs/Lib.antt  proofs/Invariants.antt   // spec + proof per slice
```

## UI Contract

`build-state-view` and `build-state-change` end by invoking the shared `ui-contract` skill when handover is on (publishes the
slice's read/write contract for the UI build kit; skipped with handover off). Decide for your stack where it is derived from — see
the `UI Contract` section of those two skills — or override the skill entirely by shipping
`.claude/skills/ui-contract/SKILL.md`.
