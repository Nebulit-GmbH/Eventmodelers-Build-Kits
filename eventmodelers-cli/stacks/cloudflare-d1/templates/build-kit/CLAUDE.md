# Project Configuration

This project is a Cloudflare Worker: [Emmett](https://event-driven-io.github.io/emmett/) stores events in
Cloudflare D1, [Pongo](https://github.com/event-driven-io/Pongo) read models live in the same D1 database, and
[Hono](https://hono.dev/) routes HTTP requests. Read the `{Context}Events.ts` files in `src/slices/` to understand
the global structure.

## Runtime Constraints (Cloudflare Workers)

- No file system at runtime: slices cannot be discovered by a glob. Every slice registers itself in
  `src/common/slices.ts` (routes, processors) and, for read models, `src/common/eventStore.ts` (projections).
- No long-running processes: automations do not poll. `src/common/processors.ts` drains every processor from its
  checkpoint and stops; the Cron Trigger in `wrangler.jsonc` runs it every minute, `POST /_system/processors` on demand.
- No random values or I/O at module load (global scope). Create everything that needs them inside a handler.
- Node-only packages (`pg`, `knex`, `express`, `fs`) do not run here. Do not add dependencies from slice work.
- The event store owns the schema: it creates its tables and every projection's Pongo collection. There are no SQL
  migration files.

## File Structure Constraints

- **Strict Path Limitation**: if not instructed otherwise, only check `src/slices/{slicename}/*.ts`
- **Slice Organization**: Each feature/domain should be organized as a separate slice

## Code Standards

- **Language**: TypeScript only
- **Module System**: Use ES modules (import/export)
- **Type Safety**: Ensure all code is properly typed

## Development Guidelines

1. Each slice should be self-contained and focused on a specific domain
2. Maintain clear separation of concerns within each slice
3. Follow TypeScript best practices for type definitions and interfaces

Only check src/slices/{slice}/*.ts, do not check subfolders unless explicitely tasked to.
If not tasked explicitely to change routes, ignore routes*.ts — except the `routes.ts` of the slice you are
building: the build skill owns that file, and its `@openapi` block has to stay in step with the slice's
fields (the `openapi-annotation` check blocks the commit otherwise).

Ignore case for files and slices in prompts. "CartItems" slice is the same as "cartitems"

Do not change files with tests unless explicitely instructed, or the change brings the test in line with slice.json (e.g. step 4's field/spec diff): *.test.ts

Tests run with Vitest inside the Workers runtime (`@cloudflare/vitest-plugin`), against a local D1 database.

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
4. **Baseline gate**: run `npx @eventmodelers/cli build-baseline check --scope backend` first and act only on its verdict — `UNCHANGED` means nothing on the board changed since the last recorded build: do not rebuild, just run the slice's tests and finish; `NO_BASELINE`/`UNKNOWN` mean one full field-by-field diff of slice.json against the code; `CHANGED` (`ELEMENTS_CHANGED`) means the same diff, to fix every drift. After the checks pass and before committing, run `build-baseline record --scope backend`. A screen or UI prompt change never triggers a backend build.
5. **Verify against slice.json**: After the skill completes, check that every command field, event field, and specification in slice.json appears in the implementation. No invented fields — if it is not in slice.json, it must not be in the code. This applies even when the slice was previously `Done` and reappears as `Planned` — never dismiss a mismatch as "already implemented" or harmless drift; diff slice.json against the code field by field and update the code to match every change.
6. Run quality checks (`npm run build:ts`, then the slice tests only: `npx vitest run src/slices/{context}/{SliceName}`).
7. If checks pass, commit with `feat: [Slice Name]` and set slice status to `Done`. For STATE_VIEW/STATE_CHANGE slices when `handover` is enabled the status to set is `Waiting`, not `Done` — see the `ui-contract` skill, Step 4.

After you are done, automatically run the tests for the slice that was edited.

## Commit Scope Guard

A pre-commit hook (`.githooks/pre-commit`, installed via `init --hooks` — see its own project's setup)
runs `.build-kit/lib/check-commit-scope.cjs` on every commit that touches `src/slices/{context}/{slice}/`.
It loads every check under `.build-kit/lib/checks/` and rejects the commit if any of them find a problem:

- **blocked-paths** — `package.json`/lockfiles, `src/index.ts` and `wrangler.jsonc` are never touched by slice work
- **slice-scope** — everything staged must be inside the slice folder or a documented exception:
  `src/slices/{context}/{Context}Events.ts`, `src/common/slices.ts` or `src/common/eventStore.ts`
- **test-file-present** — a changed Command/Projection/processor file needs a sibling `*.test.ts`
- **no-invented-fields** — heuristic: flags a field used in code that isn't declared anywhere in
  `.build-kit/.slices/{context}/{slice}/slice.json`
- **spec-coverage** — heuristic: the test file needs at least as many `it(...)` blocks as slice.json
  has `specifications[]` entries
- **openapi-annotation** — every handler in a slice's `routes.ts` needs an `@openapi` JSDoc block
  above it, keyed on the registered path (`:param` written as `{param}`); without it the endpoint
  never reaches `/api-docs` or `/swagger.json` (`scripts/openapi.ts` builds both from these blocks)
- **tsc-build** — `npx tsc --noEmit` must still pass

If a commit is rejected, split it — commit the out-of-scope file separately from the slice work, or add
the missing test/fix the field — rather than passing `--no-verify`. Run `npm run run:checks` any time
you want to check your current work (by default this checks every uncommitted change — staged,
unstaged, and untracked; pass `-- --staged` to check only what's staged, matching what the pre-commit
hook itself checks). To add a new check, read `.build-kit/lib/checks/README.md` and drop in a file
following its interface — no other wiring needed.

## Example Slice Structure

```
src/slices/{context}/
├── {Context}Events.ts            ← event types of the context (union)
├── {StateChangeSlice}/
│   ├── {SliceName}Command.ts     ← decide/evolve/handle
│   ├── {SliceName}.test.ts       ← DeciderSpecification tests
│   └── routes.ts                 ← Hono POST endpoint
├── {StateViewSlice}/
│   ├── {SliceName}Projection.ts  ← Pongo read model projection
│   ├── {SliceName}.test.ts       ← projection evolve tests
│   └── routes.ts                 ← Hono GET endpoint
└── {AutomationSlice}/
    ├── {SliceName}Command.ts
    ├── {SliceName}.test.ts
    └── processor.ts              ← reactor options
```

## Running Locally

`npm run dev` starts the Worker with Wrangler at `http://localhost:8787`, on a local D1 database in
`.wrangler/state`. Outside production the schema is created on the first request. To run automations now
instead of waiting for the Cron Trigger: `curl -X POST http://localhost:8787/_system/processors -H "Authorization: Bearer <MIGRATION_TOKEN from .dev.vars>"`.