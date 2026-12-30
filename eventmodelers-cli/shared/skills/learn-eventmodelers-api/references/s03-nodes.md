## 3. Nodes

**File**: `src/slices/change/api-nodes/routes.ts`

All node endpoints require header: `x-user-id`

Also send `x-agent-id` (`$EVENTMODELERS_AGENT_ID`) on every write — that is what attributes the change to this agent by name on the board — and, while working a prompt that came from a chat, `x-chat-session-id` (`CHAT_SESSION_ID`), which ties the change to that conversation. See **Authentication & Headers** above.

### POST `/api/org/:orgId/boards/:boardId/nodes/events`
Submit node change events.

Any `node:created` event carrying a `chapterId` plus `cellId`/`cellName` (i.e. placing a node on a timeline) also triggers a best-effort, fire-and-forget auto-connect to type-compatible neighbors — same rules as the auto-connect endpoint below. Failures there never fail this call.

A `node:deleted` event cascades: if the deleted node is a chapter (timeline), every node placed in one of its cells and any node parented to it (e.g. a SLICE_BORDER spanning one of its columns) is deleted too, along with all their edges.

**A linked copy is read-only except for its example data.** On a COMMAND, EVENT or READMODEL with `meta.linkedTo`, changing the title, description, fields or other content is refused with `400 LINKED_COPY_READ_ONLY` (`context: {nodeId, originalId, attributes}`), and the whole batch is rolled back. Edit `originalId` instead. Still allowed: `example` values (send the complete `fields`, nothing else changed), values equal to the original's (this is how you refresh an outdated copy — original first, copy second, in one batch), and moving, deleting or unlinking (`linkedTo: null`). Screens and automations can only be linked on the canvas; the API does not protect those. A linked HTML_SCREEN has its own `pages`, marks and background (nothing syncs them); a linked SCREEN shows its original's picture, so a picture sent to the copy is stored but never shown — send it to the original. A `node:sync` that leaves `linkedTo` out keeps the link. A link to an element of another type is refused with `400 LINK_TYPE_MISMATCH`, a link to an element that is itself a copy with `400 LINK_SOURCE_ALREADY_LINKED`, and linking an element that has copies of its own with `400 LINK_TARGET_HAS_COPIES` (link those copies to the new original first; one batch in that order works).

**Request body**: `NodeChangeEvent[]`

Every event carries its own `id` — **required**, a fresh uuid per event and never the node id. An event without one is rejected (`400`, invalid event shape). It keys the response's `hashes` map, and it is what makes a resubmit safe: the board-event insert ignores a conflicting id, so the same batch sent twice writes one history row per event rather than two.

Don't send `boardId` or `timestamp` per event: the board is the path's (the one this request was authorized for) and the timestamp is the server's. Both are ignored if sent — older payloads that include them still work.

```typescript
interface NodeChangeEvent {
  id: string                    // required — fresh uuid per event, NOT the node id; keys the response's hashes map
  eventType: 'node:created' | 'node:changed' | 'node:deleted'
  nodeId: string
  // boardId / timestamp: don't send them — server-derived, ignored if present
  userId?: string
  hash?: string                 // content hash
  changedAttributes?: string[]  // dot-paths e.g. 'meta.title'
  node?: {
    id: string
    data: {
      backgroundColor?: string  // HTML_SCREEN: stored as meta.backgroundColor — read it there
      title?: string
      url?: string
      linkedTo?: string            // rendering mirror only — meta.linkedTo (below) is authoritative
      // ...other node data fields
      // Do NOT set a "type" here — the server derives the node's render type from
      // meta.type automatically. Setting one yourself risks it being read as the
      // render type itself and breaking rendering.
    }
  }
  meta?: {
    type: ElementType
    title?: string
    description?: string
    fields?: Record<string, unknown>
    linkedTo?: string            // origin node id — the authoritative linked-copy pointer
    // ...
  }
  edges?: Array<{
    id: string
    source: string
    target: string
    sourceHandle?: string
    targetHandle?: string
  }>
  chapterId?: string   // for cell placement
  cellName?: string    // spreadsheet-style, always <letter(s)><number> e.g. "B2", "AA10" — pass through as-is, never decompose or interpret it
}
```

**Response**: `200` — `{ hashes: { [eventId: string]: string } }`

---

### GET `/api/org/:orgId/boards/:boardId/nodes`
List a board's nodes. **A filter is required**: a call with none of `type`, `name`, `chapterId`, `toplevel=true` or `cellId`/`colId` (with `timelineId`) is `400 NODES_FILTER_REQUIRED`, because it would load the whole board — a `projection` alone does not count. Read a board in parts: `toplevel=true` (the nodes in no chapter), then `chapterId` per chapter; or fetch known ids with `POST …/nodes/query`.

**Query params** (each at most once — a repeated or nested param is `400 QUERY_PARAM_INVALID`):
- `type?: ElementType` — exact match.
- `name?: string` — partial, case-insensitive title match.
- `chapterId?: string` — only nodes placed in this chapter (timeline).
- `toplevel?: "true"` — only the nodes placed in no chapter (the chapters themselves, contexts, drawings); not combinable with `chapterId`, `cellId` or `colId` (`400 TOP_LEVEL_FILTER_CONFLICT`).
- `projection?: "line" | "fields"` — `line`: compact `{id, type, title, fields?}` per node (`fields` = attribute names only, absent on nodes without fields); `fields`: `{id, type, title, parentId, fields?}` with the full field definitions as stored, but no html, description, sketch or grid data. Either instead of the full record. Neither form carries `cellName` — address existing nodes by `id`. Any other value is `400 PROJECTION_INVALID`.
- `cellId?: string` — return only the node occupying this timeline cell (format `<rowId>-<colId>`). Requires `timelineId`. Empty array if the cell is unoccupied.
- `colId?: string` — return every node occupying this column, across *all* rows of the timeline (e.g. to check for an existing COMMAND/READMODEL/SCREEN/AUTOMATION before placing one, since the server caps those at one per column even across separate lane rows). Requires `timelineId`. Combine with `type` to narrow to one element type.
- `timelineId?: string` — the CHAPTER node `cellId`/`colId` are resolved against. Required together with either of those two; `400` if omitted.

Cell/column occupancy lives only in the CHAPTER node's `meta.timelineData.cells`, never on the node rows themselves — this endpoint resolves `cellId`/`colId` against that timeline internally so callers don't have to fetch and parse the whole chapter node just to check occupancy.

**Response**: `200` — node record array (or `line`/`fields` projections). `400` — `cellId`/`colId` given without `timelineId`, `PROJECTION_INVALID`, or `QUERY_PARAM_INVALID`. `404` — `timelineId` doesn't reference an existing CHAPTER node with grid data.

---

### POST `/api/org/:orgId/boards/:boardId/nodes/query`
Fetch a known set of nodes in one call.

**Body**: `{ "ids": string[], "projection"?: "line" | "fields" }` — `ids` non-empty. Missing ids are silently omitted. Without `projection`, full stored records; `line`/`fields` give the shapes above. Neither carries `cellName`.

**Response**: `200` — node array. `400` — `ids` empty/not an array, or `PROJECTION_INVALID`.

---

### GET `/api/org/:orgId/boards/:boardId/nodes/:nodeId`
Get a single node.

**Query params**:
- `projection?: "cells" | "edges"` — `cells` (CHAPTER nodes only) returns just `{rows, columns, cells}` — read `cells` directly, not `.meta.timelineData.cells`; `edges` (any node) returns `{nodeId, edges}`, its inbound/outbound connections, without the node's content. Omit for the full stored node (no `cellName`).

**Response**: `200` — node record or the requested projection. `400` — `PROJECTION_INVALID`, `PROJECTION_NODE_TYPE_MISMATCH` (`cells` on a non-CHAPTER node), or `TIMELINE_NO_GRID` (a CHAPTER without grid data). `404` — node not found: `{ error, code: "NODE_NOT_FOUND", context }`.

---

### POST `/api/org/:orgId/boards/:boardId/nodes/:nodeId/auto-connect`
Auto-connect a node to its timeline neighbors — mirrors the frontend's auto-connect-on-place behavior. Looks only at the node's own timeline column and the previous column (never ahead), and creates `edge:added` events to every type-compatible neighbor found there, using the same pairing rules as connections created via node events (COMMAND→EVENT, SCREEN→COMMAND, EVENT→READMODEL, READMODEL→SCREEN, READMODEL→AUTOMATION, AUTOMATION→COMMAND).

Incompatible or already-connected neighbors are reported in `skipped`, not an error. Returns an empty result for nodes not placed on any timeline, or not a connectable element type (e.g. SCENARIO/spec nodes are never auto-connected).

A COMMAND is driven by exactly one upstream trigger — one SCREEN or one AUTOMATION, never both. The previous column's SCREEN/AUTOMATION is skipped whenever the COMMAND already has an inbound trigger, whether that's a SCREEN or AUTOMATION sitting in its own column, or a pre-existing inbound edge already in the DB (e.g. from a prior auto-connect run or a manual connection).

**Connections (both auto-connect and `set_connection`) only ever pair nodes on the same timeline** — a node in Chapter A can never be wired directly to a node in Chapter B, even when the type pair is otherwise valid (e.g. EVENT→READMODEL). No direct cross-timeline connection is possible.

**The supported workaround is a linked copy**: place a plain EVENT node into its own swimlane on the *consuming* timeline, then call `link_element` (below) to link it to the origin node. Linking means first create, then link. `eventmodeling-checking-completeness` documents how to recognize a linked copy when reading the board — it's an intentional copy, never a duplicate to clean up.

**Response**:
- `200` — `{ connected: [{edgeId, source, target, created}], skipped: [{nodeId, reason}] }`
- `404` — node not found

---

### POST `/api/org/:orgId/boards/:boardId/connections`
Create a single type-checked directed edge between two existing nodes — the REST fallback for `set_connection`.

**Request body**: `{ source: string, target: string }` (node ids)

**Response**: `200`/`201` — `{ edgeId, source, target }` on success · `400` — the pair is not one of the allowed type combinations · `404` — a node id doesn't exist

**`EVENT → READMODEL` is conditionally exempt from column ordering** — an event in a later column can connect to a read model in an earlier column, but only when that read model already feeds an AUTOMATION (i.e. a `READMODEL → AUTOMATION` edge already exists). Such an accumulator read model is a continuously-listening projection, not a point-in-time action, so it can go on collecting events from anywhere later on its timeline (e.g. a running total feeding a downstream process). A plain display read model with no automation still rejects a backward connection — wire the `READMODEL → AUTOMATION` edge first if the backward connect is rejected and you expect this exemption to apply. This exemption is deliberate-only via this endpoint — auto-connect never infers a backward `EVENT → READMODEL` pairing. Every other pair (`SCREEN → COMMAND`, `COMMAND → EVENT`, `READMODEL → SCREEN`, `READMODEL → AUTOMATION`, `AUTOMATION → COMMAND`) is always forward-only, no exceptions. If a connection you expect to work gets rejected, retry once before concluding it's blocked — a transient rejection has been observed on an otherwise-valid pair.

---

### POST `/api/org/:orgId/boards/:boardId/nodes/:nodeId/link`
Turn a node into a linked copy of `:nodeId` — the REST fallback for `link_element`. The copy receives a full copy of `:nodeId`'s meta (a replacement, not a merge) plus `meta.linkedTo`, and is read-only from then on except for its example data (see `nodes/events` above). Linking an existing copy again refreshes it, but also replaces its own examples. COMMAND/EVENT/READMODEL only; `:nodeId` must not itself already be a linked copy.

**Request body** — exactly one of the two:
```typescript
{
  targetNodeId: string  // existing same-type node to convert into a linked copy
}
// or: create the copy in this same request
{
  place: {
    timelineId: string     // chapter to place the copy on
    columnIndex?: number   // columns are added to reach it
    lane?: string          // row id or label, when the chapter has several lanes of that type
    autoConnect?: boolean  // default true
  }
}
```

With `place` the copy inherits the original's element type and title, so a translation or automation chain no longer needs a `node:created` call before this one.

**Response**: `200` — `{ nodeId, linkedTo, type }`, plus `placed: { nodeId, cellName, columnIndex }` when `place` was used · `400` — neither or both of `targetNodeId`/`place`, type mismatch, self-link, unsupported element type, the original is itself a linked copy, or `targetNodeId` has linked copies of its own (`LINK_TARGET_HAS_COPIES`, `context: {nodeId, copyIds}` — link those to the original first) · `404` — the original or `targetNodeId` doesn't exist

---

### Screen CSS (`node.data.cssFrameworks`, `node.data.stylesheetUrls`) — which stylesheets an `HTML_SCREEN` loads

The classes in `meta.pages` only mean something with the CSS the screen loads. The full node from `get_node` / `get_nodes` / `/nodes/query` (no `projection`) carries it on the **node**, not in `meta`; `slice.json` `screens[]` does not. It applies to all pages of the screen.

`cssFrameworks`, at most one framework:

- absent, and no `stylesheetUrls` → never chosen: **Bulma 0.9.4**
- `["bulma"]`, `["bulma1"]`, `["bootstrap"]`, `["tailwind"]` → that framework (Bulma 0.9.4, Bulma 1.0.4, Bootstrap 5.3.3, Tailwind 3.4.16)
- `[]`, or absent with `stylesheetUrls` → no framework

`stylesheetUrls`: `["https://…/brand.css", …]` → the user's **own stylesheets**, loaded in this order, after the framework if there is one.

Whoever renders or rebuilds a screen (a component, a prototype, another screen of the same app) loads the same CSS and writes classes for it — never a framework's classes on a screen that has only custom stylesheets.

`create_screen` sets it with `cssFrameworks` and `stylesheetUrls` (giving either one replaces the whole choice; a URL in `cssFrameworks` or a second framework is refused with `SCREEN_CSS_INVALID`), or takes it from a **screen template** with `templateId`. `render_screen` changes it on an existing screen the same way, with new `pages` or without; left out, the CSS stays. Exception: a screen that is still empty and has no CSS chosen loads the default template's CSS with its first pages, and `render_screen` answers with it as `defaultCss`. REST: `cssFrameworks` and `stylesheetUrls` on `POST .../html-screen-nodes/:nodeId` and `POST .../html-screens/:nodeId`.

The same rules hold for `node.data` on `POST .../nodes/events` and for `nodes.actor.data` on `POST .../slices`: `400 SCREEN_CSS_INVALID`. There, `node:changed` replaces only the list you send.

### Screen templates — a screen's CSS stored for reuse

A template is only CSS: `cssFrameworks` and `stylesheetUrls`. Pages, background, orientation and everything else belong to the screen. It is offered on every board of the organization, or on one board only (`board_id` set). One template per organization and one per board can be the **default**: every *new* HTML screen without a CSS choice loads its CSS, the board's own default first. A screen made in the app takes it when it is first opened in the HTML editor, or when an agent gives it its first pages. Existing screens never change.

- MCP: `list_screen_templates { boardId }`. `create_screen` with `templateId` loads its CSS and still needs your `pages`. `render_screen` takes `templateId`, too. Read-only for agents: people store, delete and mark templates in the HTML editor.
- REST, for a signed-in person (Bearer JWT, not `x-token`): `GET /api/org/:orgId/screen-templates?boardId=`, `POST …/screen-templates` `{id, name, template: {cssFrameworks?, stylesheetUrls?}, boardId?}`, `PUT …/screen-templates/:id` `{name, template}` (overwrite), `PUT …/screen-templates/:id/default` `{isDefault}`, `DELETE …/screen-templates/:id`.

---

### Screen bubbles (`node.data.screenBubbles`) — read them

A person can pin comments to a screen as numbered speech bubbles ("this button is disabled until…", "show the total in red", "hide for guests"). They are the **author's own instructions for that spot** and often carry rules the model does not — so every agent that reads a `SCREEN` / `HTML_SCREEN` node reads them too.

- **Where**: the full node from `get_node` / `get_nodes` (no `projection`) → `data.screenBubbles = { items: [{ id, pageIndex, x, y, text }], hidden? }`. `hidden: true` only hides them on the board; the comments still count. `slice.json` `screens[]` does **not** carry them — fetch the screen node.
- **Order**: bubbles are numbered by array order; refer to them as "bubble 2" when reporting.
- **Position** (`x`/`y`): on an `HTML_SCREEN` page they are page pixels (`pageIndex` = the page), anchored to an element; on an image `SCREEN` they are fractions of the picture in 1/10000 (`pageIndex` 0). Use position only to work out *which element or region* the comment is about — on an HTML screen, the element nearest `x`/`y` in `meta.pages[pageIndex]`.
- **Scope**: on a screen shared by several slices (`meta.marks`), apply a bubble only if it sits inside the marked fragment of the slice you are working on; the rest belong to other slices.
- **Marks have names**: each entry of `meta.marks` is `{ id, pageIndex, color, name, … }` — `name` is given by the author, else automatic (`m-1`, `m-2` …), unique on the screen and stable. The marked element in the page's HTML carries `data-em-mark-id="<id>"`. Refer to a mark by its `name` when you report ("the button in `m-2`"); three marks are **fixed**: `component: true` (green, named `component`) marks a component of the page, `interaction: true` (blue, named `interaction`) marks what the user interacts with, `trigger: true` (yellow, named `trigger`) marks what starts the interaction — their names cannot be changed and there can be several of each; a fourth fixed marker, `area: true` (purple), marks a region of the page that content is shown in or placed into (a list area, a content area, a panel) — its color is fixed but its name is the author's (`area-1`, `area-2` … until given one); an older mark may have no `name` yet — use its position in the array then.
- **Read-only unless asked**: a bubble is a comment, not a model element. Act on it (build it, model it), report what you did with each one, and never delete or edit a bubble yourself. When a bubble contradicts the model or another bubble and no defensible reading exists, treat it as real ambiguity (see the questioning rule), otherwise take the reading and say so.
