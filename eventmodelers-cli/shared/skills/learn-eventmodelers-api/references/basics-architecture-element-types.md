## Architecture Overview

- **Framework**: Express.js + `@event-driven-io/emmett` (event sourcing)
- **Adapter**: `@event-driven-io/emmett-expressjs`
- **Database**: PostgreSQL via Knex
- **Storage / Auth**: Supabase
- **Route discovery**: Dynamic glob (`**/routes{,-*}.js`) loaded from `dist/src/slices`
- **Base URL** (local): `http://localhost:3000`

---

## Element Types

```typescript
MODEL_CONTEXT  // Context/domain modeling container
CHAPTER        // Timeline/sequence container — a "chapter" IS a timeline (chapterId === timelineId); the terms are used interchangeably across the API
ACTOR          // System participant (swimlane label)
AUTOMATION     // Automated action
SCREEN         // UI screen
COMMAND        // State-changing operation
EVENT          // Domain event
SPEC_ERROR     // Error scenario
TABLE          // Data table
READMODEL      // Query result / materialized view
SCENARIO       // GWT scenario
LANE           // Timeline row
SLICE_BORDER   // Slice boundary marker
MARKDOWN       // Free-text markdown note — the content type a `feedback` lane accepts (see §2)
VIDEO          // Embedded video (YouTube/Loom link in `data.url`). API/MCP-only — no palette button in
               // the UI, but renders on the board like any other node. Free-floating: create it via
               // `submit_node_events` with a position and no chapterId/cellId, same as a drawing.
DIAGRAM        // Pinned diagram (an `svg` or `mermaid` chat snippet saved to the board): `data.diagramKind`
               // (`svg` | `mermaid`) and `data.diagramSource` on the node's data, `meta.title`. Free-floating, view only. Its Regenerate button sends `/regenerate-diagram` (see that skill).
DOMAIN_STORY   // A domain story (Domain Storytelling): `data.story` is a small JSON DSL — `actors`, `workObjects`, numbered
               // `sentences` ("who does what with which work object to whom"), optional `notes`/`groups`/`layout` — drawn by the app
               // and editable on the board; `meta.title`; `data.reference` = the event model chapter it is about. Free-floating.
               // Create/change it with `create_domain_story` / `update_domain_story`, not `submit_node_events`.
INFOGRAPHIC    // Pinned infographic poster (an `infographic` chat snippet saved to the board):
               // `meta.infographicJson`. Free-floating, view only, a snapshot of the snippet.
COMIC          // Pinned multi-page comic (a `comic` chat snippet saved to the board): `meta.title`,
               // `data.comicPages` [{image, title?, alt?, caption?}] (inline SVG data URLs).
               // Free-floating, view only, resizable.
REPORT         // Pinned report chart (a `report` chat snippet saved to the board): `meta.reportJson` (the snippet's JSON
               // as a string, without `kind`/`confirm`), `meta.title`. Free-floating, view only. To change it, send a
               // `node:changed` that sets `meta.reportJson` (the `/regenerate-report` skill does).
PINNED_TABLE   // Pinned table (a `table` or `dataJourney` chat snippet saved to the board): `meta.tableJson` (the
               // snippet's JSON as a string, without `kind`; a data journey is stored as its table), `meta.title`,
               // `data.reference` = the chapter it is about. Free-floating, view only. To change it, send a
               // `node:changed` that sets `meta.tableJson` (the `/regenerate-table` skill does).
PDF            // A PDF pasted onto the board (Ctrl/Cmd+V of a PDF file, ≤ 2 MB): `meta.title` is the file name. The file
               // itself is a blob in the board's image storage under the node id (like an image, `images/<nodeId>`; a
               // `GET .../images/<nodeId>` returns the PDF bytes) — there is no text, field or data on the node.
               // Free-floating, resizable, in no chapter or cell, never part of a slice. Ignore it when building slices,
               // wiring edges or counting elements; it is reference material for people. To put one on the board, upload
               // the file to `POST .../images/<nodeId>` (the server keeps a PDF as it is) and create the node with
               // `submit_node_events` (type `PDF`, position, no chapterId/cellId). A picture pasted the same way becomes an OUTLINE.
TIMELINE_REFERENCE // Read-only view of a timeline (chapter) from ANOTHER board:
               // `meta.data.reference = {boardId, timelineId}`. Created in the UI only. It is not a real
               // chapter: no children, no handles, nothing can connect to it, and it is never part of a
               // slice. Ignore it when building slices, wiring edges or counting chapters; don't edit it.
```

---

## Field Types

Every field on a `COMMAND`, `EVENT`, `READMODEL`, `SCREEN`, or `TABLE` element (`meta.fields[]`) has a `type` from this exact set — the canonical source is the [event-modeling-spec schema](https://github.com/dilgerma/event-modeling-spec/blob/main/eventmodeling.schema.json) (`$defs.Field.properties.type`):

```typescript
String     // text
Boolean    // true / false
Int        // 32-bit integer
Long       // 64-bit integer
Double     // floating-point number
Decimal    // precise fixed-point number — prefer this over Double for money/currency
Date       // calendar date only, no time component (e.g. "2026-06-01")
DateTime   // date + time, ISO 8601 (e.g. "2026-06-01T09:00:00Z")
UUID       // universally unique identifier
Custom     // structured/nested value — use with `subfields` or `schema`
```

Other `Field` properties: `name`, `example`, `subfields[]` (nested `Field`s), `mapping`, `optional`, `technicalAttribute`, `generated`, `idAttribute`, `pii`, `tag` (the field's value tags the event for Dynamic Consistency Boundaries — DCB; see https://dcb.events), `schema`, `cardinality` (`"List"` | `"Single"`).

Use exactly these type names (case-sensitive) — not lowercase (`string`), synonyms (`Number`, `Text`, `Integer`), or types outside this set.

---

## Standard HTTP Status Codes

| Code | Meaning |
|---|---|
| 200 | OK with data |
| 201 | Created |
| 204 | No content |
| 400 | Validation error / bad input |
| 401 | Authentication required |
| 404 | Resource not found |
| 409 | Conflict (e.g. duplicate) |
| 500 | Server error |

---
