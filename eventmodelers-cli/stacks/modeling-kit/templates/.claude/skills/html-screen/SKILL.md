---
name: html-screen
description: Design and render a single real HTML/CSS screen (one or more pages) onto an HTML_SCREEN node — this is the default skill for any "design a screen" / "storyboard this" request; wireframe sketches (storyboard-screen) are used only when the user explicitly asks for one
---

# HTML Screen Designer

> **Before doing anything else**, invoke the `connect` skill — if not already connected — to resolve `TOKEN`, `BOARD_ID`, `ORG_ID`, and `BASE_URL`. Do not proceed until the connect skill has completed.

Prefer `mcp__eventmodelers__*` tools when available (registered by the `connect` skill) — the curl blocks below are the fallback for sessions without MCP connected.

> **DEFAULT SCREEN SKILL**: Reach for this skill on any ordinary "design a screen" / "storyboard this" request — it is the default, rendering a real HTML/CSS mockup onto an HTML_SCREEN node. Use `storyboard-screen` (a low-fidelity wireframe sketch onto a plain SCREEN node) **only** when the user explicitly asks for a "sketch", a "wireframe", a "low-fidelity mockup", or names the SCREEN node type directly.

> **MANDATORY RENDER**: The render call in Step 4 is **not optional**. This skill exists solely to produce rendered pages. An HTML_SCREEN node with no non-empty page is an empty placeholder that adds no value to the model. If the render call is skipped or fails, the task is incomplete — retry or report the error.

Design one or more HTML/CSS pages and render them onto an HTML_SCREEN node — creating the node if it doesn't exist yet, or updating it in place if it does. Use this to build a realistic, styled mockup (forms, tables, real page layout) rather than a wireframe sketch. Each page is a separate, standalone piece of markup — e.g. a multi-step form is one page per step, not one blob with hidden sections.

## Step 1 — Parse arguments

From `$ARGUMENTS`, extract:

| Field | How to find it | Default |
|-------|---------------|---------|
| `description` | what the screen should contain, e.g. "checkout form with card number, expiry, CVC" | required |
| `boardId` | a board ID string | from `connect` skill (`BOARD_ID`) |
| `nodeId` | the HTML_SCREEN node UUID to update, if updating an existing screen | omit when creating a new one |
| `chapterId` | timeline UUID, required when creating a new node | **ask the user if missing and no `nodeId` was given** |
| `cellName` | spreadsheet-style cell, e.g. "B2", required when creating a new node | **ask the user if missing and no `nodeId` was given** |
| `baseUrl` | explicit URL override | from `connect` skill (`BASE_URL`) |

If neither `nodeId` nor (`chapterId` + `cellName`) can be resolved, ask the user before doing anything.

## Step 2 — If updating an existing screen, load its current pages first

**Check whether the screen is a linked copy.** If `nodeId` is a screen that appears in several slices, the one you were pointed at may be a copy someone linked on the canvas: check `meta.linkedTo` (or `node.data.linkedTo`) on it. When set, two rules apply:

- **What it shows is its own** — pages, page URLs, marks, background. Load, render and mark **the node you were pointed at**. Nothing syncs these between the original and its copies: a change on the original does not appear on the copy, nor the other way round. If the change should show in every slice (a new layout, a renamed button), render it on the original and on each copy, keeping what each one deliberately shows differently (its state, its marks). If it isn't clear which is meant, change only the node you were pointed at and say in the report that the others still show the old version.
- **Its content is the original's** — title, description and fields (Step 5). Change them on the origin (the node without `linkedTo`; on a screen `linkedTo` can be a board link ending in `moveToWidget=<origin id>` — take the id from it). The API does not refuse them on the copy, so this one is on you; only `example` values belong on the copy itself. In the report (Step 6) name the origin's slice.

**Adding a page to an existing screen is never done on your own initiative.** When another skill (`experience-model`, `storyboard`, …) finds that a page would help, it lists the page and the person picks it; render only the picked pages. A page the person asked for in their own request needs no further question.

If `nodeId` refers to a screen that already has pages (i.e. this is an adjustment/tweak, or "add a page" to an existing screen — not a brand-new screen), **do not design from scratch**. Load the node and inspect `meta.pages`.

**Prefer MCP:**

```
mcp__eventmodelers__get_node { "boardId": "<BOARD_ID>", "nodeId": "<NODE_ID>" }
```

**Fallback (no MCP):** see `references/api-fallback.md` — "Step 2 — Load existing pages".

- If `meta.pages` is a non-empty array, use it as the base. For an edit to an existing page, change only that entry and keep the rest of the array untouched. For "add a page", append a new entry to the end of the array — never merge new content into an existing page.
- If it's empty or the node doesn't exist yet, design from scratch in Step 3.
- **Read `data.screenBubbles.items[]` from the same response.** They are comments people pinned to spots of the page ("make this red when overdue", "hide for guests") — treat each as a change request for that spot, apply it in the page, and tell the person how you handled each ("bubble 2 → …"). Leave the bubbles themselves untouched (the editor owns them) and keep each bubble's anchor element in the page, or it drifts. Format: `learn-eventmodelers-api` → "Screen bubbles".

Skip this step entirely when creating a brand-new node (no `nodeId` given) — go straight to Step 3.

## Step 3 — Design the page(s)

Write normal, full-size HTML/CSS for each page — as if designing a real webpage, not a tiny thumbnail. The canvas node renders this at a real page width and visually scales it down to fit, so there is no need to shrink font sizes or padding to fit a small box; design at a realistic scale (e.g. 16px body text, generous padding) and let the node handle the shrink.

Guidelines:
- **Keep it simple — this is a view-only mockup, not a working app.** No JavaScript, no interactivity beyond what a static page can show (enforced server-side, see below). Keep the CSS compact: inline styles or a handful of the screen's framework classes (see "CSS framework" below; Bulma by default) are enough — don't write a large embedded `<style>` block or reinvent what the framework already gives you for free.
- Each page is one complete, standalone HTML fragment — not a `data-step` div nested inside a shared blob. A multi-step flow (e.g. cart → payment → confirmation) is three separate pages in the array, each fully self-contained.
- **Each page may be at most 6000 characters** (the full markup string, including inline styles). The server rejects a longer page with `400 HTML_SCREEN_PAGE_TOO_LONG` (`context: {pageIndex, length, maxLength}`) and saves nothing — the render call fails as a whole. Check each page's length before rendering; if one is over, trim it (fewer inline styles, framework classes instead of custom CSS, fewer repeated sample rows) or split the content into another page. Adding a mark also counts toward the limit, since it adds attributes to the page's markup.
- Inline styles (`style="..."`) are the simplest way to keep each page self-contained.
- No `<script>` tags, no inline event handlers (`onclick`, `onload`, ...), no `javascript:` URIs — these are stripped server-side from every page before persisting regardless of what's sent. This is a static visual mockup, not an interactive prototype.
- **Fill the whole screen — width AND height.** The content is fine as designed, but it must be laid out as a *complete page*, not a card parked in the corner of an empty frame (a 190px form in the top-left of a large white screen is the failure). Wrap every page in one outermost element with `style="min-height:100vh;width:100%"` and a full-bleed background, and compose the page so its content spans the area: an app shell (top bar or sidebar plus a main area), the form/list placed in a wide section or grid, and sensible spacing — not a small widget on blank space. Even a single small form gets the shell around it (header, page title, centered or two-column layout using the whole width).
- **Full width by default — no fixed or maximum widths.** Unless the user explicitly asks for a specific width (e.g. "mobile layout", "420px card"), the page fills the whole screen. The preview, the movie strip and the board all render a page at a simulated device width and scale it to the frame, so the top-level container must stretch to the full width: no `max-width`, no fixed `width: 420px` / `w-[420px]` / `.container` / `mw-*` on the outermost element, and no auto-centered narrow card. Use `width:100%` (or nothing, a block element is already full width) with ordinary padding. A narrow card in a wide viewport shows as a small box in the corner. Inner pieces may be sized relative to the page (grid columns, percentages, `flex`), and a form may sit in a full-width section, but nothing at the top level caps the width. A real page background (e.g. a light gray full-bleed background) reads more realistically than a bare form floating on white.
- Don't add `<html>`/`<head>`/`<body>` tags to a page — every page is a body-only fragment. The canvas wraps each page in its own `<html><head>` (stylesheet + resize script) `<body>...</body></html>` at render time, so anything sent is placed inside that generated `<body>`.
- **CSS framework — one per screen.** Each screen loads exactly one CSS framework (or none) into every page's `<head>`, chosen by the user in the HTML editor's header and stored on the node as `cssFrameworks` (an array holding one id: `"bulma"`, `"bulma1"`, `"bootstrap"` or `"tailwind"`; `[]` = none). The user's own stylesheets are a separate list, `stylesheetUrls`, loaded after the framework or without one. A screen where nothing was chosen gets **Bulma 0.9.4**. Write markup for the framework the screen uses, and never mix classes from several frameworks in one screen:
  - **Bulma 0.9.4** (default) — classes like `title`, `button`, `is-primary`, `field`/`control`/`input` work out of the box. Note headings need a size modifier too, e.g. `class="title is-1"` — a bare `title` class alone is always 2rem regardless of the tag (`h1` vs `h2` etc.).
    **Bulma pitfall — never put a `subtitle` right after a `title`** (a card with a name and a description underneath): Bulma 0.9.4 has `.title + .subtitle { margin-top: -1.25rem }`, which pulls the description **up over the name** and makes the two overlap (worst with small titles like `title is-6`). For a description under a heading use a plain element — `<p class="is-size-7 has-text-grey">…</p>` — and keep `title` for headings only. The same family of overlaps: negative margins, a fixed `height` on a block whose text can wrap, `position:absolute` on text, `line-height` below 1.2.
  - **Bulma 1.0.4** (`bulma1`) — the same class names except `tile`/`is-ancestor`/`is-parent`/`is-child`, `is-vertical`, `heading`, `number`, `is-variable`, `is-marginless` and `is-paddingless`, which no longer exist (use `grid`/`cell`, `columns`, `m-0`, `p-0`). Colours and spacing differ from 0.9.4, so never treat the two as the same.
  - **Bootstrap 5.3.3** — CSS only (no JS, so no working dropdowns/modals/collapse): `container`, `row`/`col-*`, `card`, `btn btn-primary`, `form-control`, `table`, etc.
  - **Tailwind 3.4.16** — utility classes only (`flex`, `p-6`, `bg-gray-100`, `rounded-lg`, ...), built in the page by the Tailwind Play script, so arbitrary values like `w-[320px]` work too. Don't write `@apply`, a `tailwind.config`, or any `<script>`/`<style type="text/tailwindcss">`; stick to utility classes.
  - **Custom stylesheets** (`stylesheetUrls`, `https://…` URLs) — the user's own CSS, loaded in that order, after the framework if `cssFrameworks` names one. Without a framework, write only classes of these stylesheets. Reuse the classes the existing pages use; fetch the stylesheet to see what else it offers instead of guessing names.
  - **None** — the page is unstyled apart from the browser defaults, so use inline styles for everything.

  When a screen already exists (Step 2), keep using whichever framework its existing pages use — read `cssFrameworks` and `stylesheetUrls` from the node's data (`node.data`) if they are returned, otherwise infer it from the classes in `meta.pages`. Don't switch frameworks on your own while editing; do it when the user asks (Step 4, "Changing the CSS").

  **For a new screen, decide the CSS in this order** and stop at the first that applies:
  1. The user named a framework, a stylesheet URL or a template.
  2. **A screen template** — `mcp__eventmodelers__list_screen_templates { "boardId": "<BOARD_ID>" }` returns the CSS people stored for reuse: `cssFrameworks` and `stylesheetUrls`, no pages. Take the one marked `isDefault` (with `thisBoardOnly` first), or one whose name clearly fits. For the layout and the classes to use, look at the board's existing HTML screens with the same CSS; without any, fetch its stylesheets.
  3. **Match the board**: load one or two existing HTML screens of the same chapter (else of the board) and use their `cssFrameworks` and `stylesheetUrls`, so all screens of one app look alike.
  4. Bulma 0.9.4.

  Then pass it on `create_screen` (Step 4), together with your `pages`: `"templateId": "<id>"` takes over the template's CSS, `"stylesheetUrls": ["https://example.com/brand.css"]` and/or `"cssFrameworks": ["bulma1"]` (at most one framework) set it directly. Giving either one replaces all of the template's CSS, so send both to have both. A template has no pages, so `templateId` always needs your `pages`, too. With none of them, the server uses the CSS of the default template, else Bulma. `render_screen` keeps a screen's CSS unless you send one of the three. Exception: a screen that is still empty and has no CSS chosen (made in the app, never edited) is a new screen: decide its CSS in the order above and send it. Without a choice it loads the default template's CSS, and the answer has it as `defaultCss`; if your pages use other classes, render them again.

  **Older server** — `list_screen_templates` doesn't exist and `create_screen` lists no `cssFrameworks`: skip 2 (own stylesheets are not possible there), and set any framework other than Bulma in one more call right after Step 4. Read the node with `get_node` and send its **whole** `node` object back with only `data.cssFrameworks` added, as a `node:changed` through `submit_node_events` (`changedAttributes: ["node.data.cssFrameworks"]`) — a partial `node` loses the screen's `position`.

  The CSS has to match the classes you wrote; with the wrong one the page renders broken.

### Marks — only when the user explicitly asks for one

The canvas has a native "Marks" feature (outline highlight, plus an optional "blur outside" or "white outside" spotlight) for calling out part of a screen — confirmed against the app's own source (`HtmlEditorModal.tsx`, `canvas/nodes/markHtml.ts`, `markBlur.ts`, `markStyles.ts`, `canvas/nodes/HtmlScreenNode.tsx`). **Do not add marks by default.** Only apply marks when the request explicitly asks to highlight/mark/call out/circle/spotlight, or blur/obscure/white-out part of the screen (e.g. "highlight the submit button", "blur everything except the email field", "white out everything but the header"), or when another skill's own instructions ask for a component to be marked/highlighted (e.g. `eventmodeling-identifying-outputs` Step 5c, which explicitly requests a mark per screen copy — that counts as an explicit ask; the `experience-model` skill, when it adds pages for an interaction, which asks for the marks its steps link — that counts as an explicit ask too). An ordinary "design a screen" request gets no marks.

**Never fake this with hand-written inline CSS** (`filter:blur(...)`, `outline:...`, `opacity:...`, `pointer-events:...` on page elements) — that is not how the native feature works and won't match how the app itself renders a mark. A real mark has **two halves that must both be set together**, in the same page/meta update:

**Half 1 — bake the mark onto the target element, inside the page HTML itself.** Pick the one element that should stay sharp (a row, a card, a tile — whatever the "component" is) and add two attributes to it, merging into any `class`/other attributes it already has:
- `data-em-mark-id="em-<short-unique-id>"` — a unique id for this mark, referenced by half 2 below.
- `class="em-mark em-mark-<colorhex-without-#>"` — e.g. `em-mark em-mark-e74c3c` for the default red `#e74c3c`. This class is what actually draws the `outline:4px solid <color> !important;outline-offset:1px;` — its stylesheet is injected by the app itself at render time, not something to write into the page.

Do not add any blur/white styling directly to other elements — that part is entirely driven by half 2.

**Half 2 — add the matching entry to `meta.marks`**, an array of objects (one per mark on this node, across all its pages):

```json
{
  "id": "em-<same-id-as-the-data-em-mark-id-attribute>",
  "color": "#e74c3c",
  "pageIndex": 0,
  "blurOutside": true,
  "whiteOutside": false
}
```

- `id` — must exactly match the `data-em-mark-id` value baked into the page in half 1. This is how the app's render script finds the marked element and applies blur/white to every *other* top-level branch of `<body>` (walking down, only recursing into branches that contain the marked element — see `markBlur.ts`'s `markOutsideScript`). No coordinates are needed or supported; targeting is purely by this shared id.
- `color` — must match the color used in the `em-mark-<colorhex>` class in half 1. Default `#e74c3c` (red) unless the user names one; other options mirror the app's mark picker: `#1e293b` (dark slate), `#2ecc71` (green), `#3b82f6` (blue), `#f1c40f` (yellow), `#ffffff` (white).
- `pageIndex` — which page in the `pages` array this mark's target element is on (0-based).
- `blurOutside` — `true` to blur every other top-level section (a spotlight effect). Mutually exclusive with `whiteOutside`.
- `whiteOutside` — `true` to collapse every other top-level section to solid white instead of blurring it. Use only when the user says "white out"/"whiteout" rather than "blur" — never set both `blurOutside` and `whiteOutside` on the same mark.

Set both halves in one `node:changed` call (or immediately paired calls) so the node is never left with one half but not the other:

```
mcp__eventmodelers__submit_node_events {
  "boardId": "<BOARD_ID>", "reason": "<type>(<origin>): <why>",
  "events": [{
    "id": "<event-uuid>", "eventType": "node:changed", "nodeId": "<NODE_ID>",
    "meta": {
      "type": "HTML_SCREEN",
      "title": "<Screen Title>",
      "pages": ["<div>...<tr data-em-mark-id=\"em-abc123\" class=\"em-mark em-mark-e74c3c\">...crisp row...</tr>...</div>"],
      "marks": [{"id": "em-abc123", "color": "#e74c3c", "pageIndex": 0, "blurOutside": true, "whiteOutside": false}],
      "fields": [...]
    }
  }],
  "compact": true
}
```

Pick a fresh, short random suffix for each mark id (`em-` + a few random alphanumeric characters) — don't reuse one across nodes/marks.

**Marked screens and field scoping**: when the same underlying screen is rendered multiple times as separate nodes — once per slice, each with a different mark calling out a different part of the UI — scope each node's `meta.fields` (Step 5 below) to only the data inside that node's marked area, not the full screen. Three slice-specific screen nodes sharing one visual base should end up with three different, narrower field lists, each matching what that node's mark calls out.

## Step 4 — Render the pages

**Updating an existing node** (`nodeId` was given) — always sends the **complete** pages array, not just the changed/new entry:

**Prefer MCP:**

```
mcp__eventmodelers__render_screen {
  "boardId": "<BOARD_ID>", "reason": "<type>(<origin>): <why>",
  "nodeId": "<NODE_ID>",
  "pages": ["<div>...</div>", "<div>...</div>"]
}
```

**Pages that show a URL** — a page is either HTML or a URL (an embedded website), never both. If `meta.pageUrls` of the loaded node has any entry that isn't empty, send `pageUrls` too, one entry per page: the URL for a page that shows one (its entry in `pages` is then `""`), `""` for a page with HTML. When you remove, insert or move a page, change both arrays alike. Keep the URLs of pages you weren't asked to change, even if old HTML is still stored behind them. Without `pageUrls` the call is refused with `HTML_SCREEN_PAGE_URLS_REQUIRED`, and the message lists the stored URLs. If the tool has no `pageUrls` (older server), leave it out.

**Changing the CSS** — only when the user asks for it. `render_screen` takes `cssFrameworks`, `stylesheetUrls` or `templateId` as `create_screen` does; giving `cssFrameworks` or `stylesheetUrls` replaces the whole choice, so send both to have both. To add a stylesheet, send the stored lists plus the new URL. Leave `pages` out when the markup already fits the new CSS; when the framework changes, send all pages rewritten for its classes in the same call. If the tool lists no `cssFrameworks` (older server), use the `node:changed` call from Step 3's "Older server".

**Fallback (no MCP):** see `references/api-fallback.md` — "Step 4 — Updating an existing node".

**Creating a new node** (no `nodeId` — one is generated and placed into `chapterId`/`cellName`):

**Prefer MCP:**

```
mcp__eventmodelers__create_screen {
  "boardId": "<BOARD_ID>", "reason": "<type>(<origin>): <why>",
  "screens": [{
    "contentType": "html",
    "nodeId": "<generated-uuid>",
    "chapterId": "<CHAPTER_ID>",
    "cellName": "<CELL_NAME>",
    "title": "<Screen Title>",
    "pages": ["<div>...</div>"],
    "fields": [ /* optional — set meta.fields here too (see Step 5) instead of a separate call */ ]
  }]
}
```

**Fallback (no MCP):** see `references/api-fallback.md` — "Step 4 — Creating a new node".

Expect `204 No Content` on success from either curl call. A `HTML_SCREEN_PAGE_TOO_LONG` error means a page exceeds 6000 characters — shorten or split that page (see Step 3's guidelines) and send the call again; don't give up on the render.

## Step 5 — Define field data lineage (mandatory)

Every screen, new or updated, needs `meta.fields`: one entry per piece of data the screen displays or captures, each with a known source per `eventmodeling-information-completeness`. Input, session values and display-only calculations are `generated: true`. Displayed data names its read model (`mapping: "<ReadModelTitle>"`), even if that read model isn't on the board yet. This skill doesn't create read models or connections, but naming the source is not optional. A screen with only a title and no fields is an empty placeholder from a data-lineage standpoint, even if the mockup itself looks complete.

**For a brand-new screen** (Step 4's `create_screen` call), pass `fields` directly on that call instead of a separate `node:changed` here — one round trip instead of two. This step's separate `submit_node_events` call is still how you set/update fields on an **existing** screen (`render_screen` doesn't take `fields` either).

If this node is one of several sharing the same visual base with different marks/highlights (see "Marked screens and field scoping" above), only list the fields that fall inside *this* node's highlighted area — not every field the shared screen shows.

Set `cardinality` too (`"Single"` unless the field is a repeated/list value), then push the fields onto the node:

**Prefer MCP:**
```
mcp__eventmodelers__submit_node_events {
  "boardId": "<BOARD_ID>", "reason": "<type>(<origin>): <why>",
  "events": [{
    "id": "<event-uuid>", "eventType": "node:changed", "nodeId": "<NODE_ID>",
    "changedAttributes": ["meta.fields"],
    "meta": { "type": "HTML_SCREEN", "fields": [
      {"name": "status", "type": "String", "example": "confirmed", "mapping": "ActiveReservationView", "cardinality": "Single"}
    ] }
  }],
  "compact": true
}
```

**Fallback (no MCP):** see `references/api-fallback.md` — "Step 5 — Define field data lineage".

## Step 6 — Report back

Tell the user:
- The node ID that was created or updated
- How many pages the screen now has
- Whether the render succeeded (HTTP 204)
- Any errors