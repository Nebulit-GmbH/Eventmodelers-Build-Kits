---
name: build-state-change
description: TODO — one-line description of how a write-side slice (command validated against replayed events, new events emitted) is implemented for your stack (see an existing stack's build-state-change/SKILL.md under stacks/<name>/templates/.claude/skills/ for the level of detail expected)
---

# Build State Change Slice

> **TODO — placeholder installed by `init --build-kit`.** Study an existing stack's
> build-state-change/SKILL.md (stacks/node, stacks/supabase, stacks/axon, or stacks/umadb,
> under `templates/.claude/skills/`) for the level of detail expected, then rewrite
> every section below for your stack's real conventions — file layout, naming, and
> the actual framework/language idioms. Delete this callout once done.

> Before doing anything else, read the slice definition from `.slices/{Context}/{slicename}/slice.json`.
> This file is the **source of truth** for all fields, events, and metadata — never invent
> fields not defined there. Keep this line verbatim; it applies to every stack.

---

## What a State Change Slice is

TODO — describe a write-side slice (command validated against replayed events, new events emitted) in terms of your stack's own primitives.

## Step 1 — Read the slice.json

From the slice definition, extract:
- **sliceName** — the slice title
- **context** — the bounded context
- **commands[]** — list of commands with their data fields
- **events[]** — list of events emitted by each command
- **specifications[]** — test scenarios (given/when/then)

- **UI contract** — the backend slice's published write (`POST`) contract: look it up as described in the
  `ui-contract` skill ("How the UI build kit looks the contract up": the `## UI Contract` entry in
  `slice.json` `notes[]`, parse only its `ui-contract` block — an OpenAPI operation). It fixes the request: the path (+ path `parameters`), the exact `requestBody` properties, the 2xx `responses` entry, and every non-2xx response (status + description) — surface each error code as its own user-facing state, not one generic failure. When absent, the backend slice isn't
  built or re-fetched yet: build against `slice.json` and note the assumption as a code comment.

> **Slice documentation**: the slice's own `description` (slice.json, top level — markdown with the general rules and information about the slice) states what the slice covers and which rules apply. Read it before building; its rules, defaults and constraints are requirements like the specifications (never override them, never invent beyond them), and an `## Implementation Guidelines` section in it is to be followed. Absent when the slice has none.

> **Business rules**: slice.json may carry a top-level `businessRules` (markdown) — the slice's *general* business rules. They are context only: the GWT `specifications[]` are the concrete, stronger source, so derive behaviour and tests from the scenarios. Read the rules first to understand the intent; where a scenario contradicts a rule, follow the scenario and flag the gap (comment or progress note) instead of silently resolving it. A rule no scenario illustrates is a gap too: note it, don't invent behaviour.

> **Chapter info**: if `chapters.json` exists in the context folder (next to `index.json`, the parent of the slice's folder), read it too. Take the entry whose `id` equals the slice's `chapterId`: its `description` (markdown on what the chapter covers) and, for the lane the slice's elements sit in (match their `lane` / `aggregate` to a lane `label`), that lane's `description`. They carry the same weight as the slice documentation — rules, defaults and constraints are requirements, an `## Implementation Guidelines` section is to be followed — and where they conflict with the slice's own `description`, the slice wins. Skip silently when the file, the entry or the descriptions are absent.
> **Comments & description**: each element carries a `comments: string[]` array (board comments) and a `description` field — use them as implementation hints, and resolve consumed comments via `POST <BASE_URL>/api/org/<ORG_ID>/boards/<BOARD_ID>/nodes/<nodeId>/comments/<commentId>/resolve`.

---

## Step 2 — TODO (your stack-specific implementation steps)

TODO — file layout, naming conventions, framework idioms, how the handler/projection/reactor is wired up.

## Quality gate

TODO — this stack's build command and how to run only this slice's tests (not the full suite).
