---
name: connect
description: Resolve eventmodelers connection config (token, boardId, baseUrl) from inline params or .eventmodelers/config.json — ask the user for missing values, persist them, and add the file to .gitignore. All other skills invoke this first.
---

# Connect — Resolve Eventmodelers Config

**Every other skill invokes this skill first** before any API call. Do not proceed until `TOKEN`, `BOARD_ID`, `ORG_ID`, `BASE_URL` are resolved.

MCP (`mcp__eventmodelers__*`, registered in step 3.5) is the preferred transport; curl is the fallback for hosts without MCP or for endpoints the MCP server doesn't expose (see `learn-eventmodelers-api`).

## Gate — already resolved this session? Stop here.

If the four values are already resolved and verified earlier in this session — including earlier in the *same turn* (one skill invoking another, e.g. `add-next-slice` → `html-screen`) — every further "invoke `connect`" is satisfied by reusing them. Do not re-run anything below. Re-run only when a value must change: a fresh `401`/`403`/access-denied, a different `board_id`, or a new inline param overriding what you hold.

**Subagents are a fresh session** — put the resolved values inline in their prompt (`token=… board=… org=… baseUrl=…`, plus `agent=…` / `session=…` when you have them). Four inline values finish this skill at once: no config walk, no questions, no persist, no verify; print `Connected — board <BOARD_ID>` and return.

## Resolution order

**inline param > `.eventmodelers/config.json` > ask the user.** `baseUrl` defaults to `https://api.eventmodelers.ai`, never asked.

0. **Inline** (`token=`, `board=`, `org=`, `baseUrl=`, optional `agent=`, `session=`; `token=$EVENTMODELERS_TOKEN` is an inline token — keep the reference, never the value). Load `references/inline-params.md` only when an inline param is present.
0.5. **`AGENT_ID`** (optional, agents only: `$EVENTMODELERS_AGENT_ID`, else `agentIds.*` in the config; none → human session, omit `x-agent-id`). Load `references/agent-id.md` only when running as an agent.
1. **Config file** — the first `.eventmodelers/config.json` found walking up from the cwd (keys `token`, `boardId`, `organizationId`/`orgId`, `baseUrl`). All four present → skip to step 4, do not persist. Load `references/config-file.md` for the walk script and file format.
2. **Ask** only for what is still missing. Load `references/ask-for-values.md` for the exact questions and the paste formats.
3. **Persist** (only after step 2 collected something interactively) — merge into `.eventmodelers/config.json`, ensure it is in `.gitignore`, tell the user. Script: `references/config-file.md`.
3.5. **MCP server** — idempotent, every time: ensure `.mcp.json` has an `eventmodelers` entry (`<BASE_URL>/mcp`, headers `x-token: ${EVENTMODELERS_TOKEN}`) and `.claude/settings.local.json` `env` holds `EVENTMODELERS_TOKEN`, gitignored. No `eventmodelers` entry yet → load `references/register-mcp.md`; entry present → nothing to do.
4. **Verify** — `get_nodes { type: "CHAPTER", projection: "line" }` (or the curl equivalent) once per session. Load `references/verify.md` when MCP is not visible, the call fails, or it needs re-authentication (status-code table, `401`/`403`/`404` handling).

## What to persist, and the security rule

- Persisted: `token`, `boardId`, `organizationId`, `baseUrl` in `.eventmodelers/config.json`; `EVENTMODELERS_TOKEN` in `.claude/settings.local.json` `env`. Never persist `session=` or `EVENTMODELERS_AGENT_ID`, and never write the literal text `$EVENTMODELERS_TOKEN` into a file.
- **The token is a secret and never appears in a committed file.** `.eventmodelers/config.json` and `.claude/settings.local.json` are gitignored (check, then append to `.gitignore`); `.mcp.json` carries only the `${EVENTMODELERS_TOKEN}` placeholder. Never log or echo the token. It grants write access to the whole organization — treat it like a password.
- A `401`/`403` (curl) or access-denied (MCP) mid-session → re-invoke this skill before retrying.

## Variables and headers

`TOKEN` (`x-token`), `BOARD_ID`, `ORG_ID`, `BASE_URL`; optional `AGENT_ID` (`x-agent-id`) and per-turn `CHAT_SESSION_ID` (`x-chat-session-id`, or `sessionId` on MCP writes). Board URLs: `<BASE_URL>/api/org/<ORG_ID>/boards/<BOARD_ID>/...`. Load `references/variables-and-headers.md` before writing curl calls.

**Audit trail — every board write carries a `reason`.** Each node/edge event (`reason` on the event in `submit_node_events` / `POST .../nodes/events`) and every MCP write tool call (`create_screen`, `render_screen`, `add_scenario`, `add_storyline`, `place_element`, `set_connection`, `delete_node`, `claim_slice`, `update_slice_status`, …; top-level `reason` argument) takes one. This is the one place the template lives.

**Template: a conventional commit — `<type>(<origin>): <why>`** — lowercase type, origin as the scope, then one or two short sentences of reasoning. Max 200 characters (longer is cut).

- **type** — the kind of change, as in conventional commits. One of: `feat` (adds an element, screen, scenario or field), `fix` (corrects a mistake, typo or gap), `refactor` (renames, moves or restructures without changing meaning), `chore` (housekeeping: connections, columns, slice status).
- **origin** (the scope) — what set the change in motion. One of:
  - `user-prompt` — the person asked for it in chat or in a queued prompt.
  - `comment` — a board comment or feedback (`apply-feedback`, `handle-comment`) asked for it.
  - `task` — a queued task or build instruction (a slice to build, a status to move) that you carry out as given.
  - `follow-up` — a consequence of a change you already made in this run: carrying a rename or new field through the connected chain, wiring what you just placed.
  - `agent-decision` — nobody asked; your own judgment (a gap you found, a model rule you applied).
- **why** (the description) — your reasoning: why *this* change, in your own words, so a teammate reading the history understands the decision without opening anything. For `user-prompt`/`comment` say what was asked and how that led here; for `follow-up` name the earlier change; for `agent-decision` name what you saw and why you acted.

Good: "feat(user-prompt): Asked for a bike rental flow, so I opened a Rentals chapter with the pickup screen first." · "feat(comment): Anna said cancellation within 24h must be free, so the refund scenario has no fee." · "refactor(follow-up): Renamed customerId on the command, so the event and read model carry the same name." · "fix(agent-decision): The spec had no event to assert on, so I added one." · "chore(task): Slice build finished and tests pass."

Not a reason: a title or description of the element ("Slice 4: pickup", "Zoo model slice 3", "Adds sessionId field", "feat(user-prompt): Fact that a child was enrolled." — right prefix, but the description just names the event). A real why contains a cause: it says what was asked or seen and **so/because** that is why this element exists ("feat(user-prompt): Asked for a farm model with children, so the enrollment fact is the first event on the timeline.") — that says what it *is*, not why you did it. The prefix alone is not enough either — the description must say why.

Every example call in the skills carries `"reason": "<type>(<origin>): <why>"` — replace it with a real one on **every** write, screens (`create_screen`, `render_screen`) and specs (`add_scenario`, `add_storyline`) included. Several elements of one request may share the same reason. The server accepts a write without one, but an agent never sends one without it. In a batch, every event states its own.

## Reading the board (Step 5) — cheapest read first

Fetch once, index in memory. Default: `get_board_outline` for orientation; `get_nodes` with `projection: "line"` (names) or `"fields"` (field types/examples), scoped by `chapterId`/`nodeIds`. Full `meta` (HTML pages, descriptions, positions) only when the task is about screen HTML, descriptions or layout. A multi-node write is one `submit_node_events` call; mint ids once per turn. Load `references/read-discipline.md` for the decision table with costs, the slice-status note and id rules.
