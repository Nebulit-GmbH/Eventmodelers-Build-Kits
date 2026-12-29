# HTML Screen Designer — curl Fallback Calls

Only needed when MCP is not connected. Every call below has an MCP equivalent in the main SKILL.md — always prefer that.

Each entry in `pages` may be at most 6000 characters — a longer page returns `400 {"code": "HTML_SCREEN_PAGE_TOO_LONG", "context": {"pageIndex", "length", "maxLength"}}` and nothing is saved.

## Step 2 — Load existing pages

```bash
curl -s "$BASE_URL/api/org/$ORG_ID/boards/$BOARD_ID/nodes/$NODE_ID" \
  -H "x-token: $TOKEN" \
  -H "x-user-id: agent"
```

## Step 4 — Updating an existing node

```bash
curl -s -X POST "$BASE_URL/api/org/$ORG_ID/boards/$BOARD_ID/html-screens/$NODE_ID" \
  -H "x-token: $TOKEN" \
  -H "x-user-id: agent" \
  -H "Content-Type: application/json" \
  -d '{"pages": ["<div>...</div>", "<div>...</div>"]}'
```

If the screen has page URLs (`meta.pageUrls`), add them, one entry per page: `{"pages": ["<div>...</div>", ""], "pageUrls": ["", "https://example.com/orders"]}`. Left out, the call returns `400 HTML_SCREEN_PAGE_URLS_REQUIRED` with the stored ones in `context.pageUrls`; a page with both HTML and a URL returns `400 HTML_SCREEN_PAGE_URLS_INVALID`.

To change the CSS, add `cssFrameworks` and/or `stylesheetUrls` (either one replaces the whole choice), with `pages` or without: `{"cssFrameworks": ["tailwind"], "stylesheetUrls": ["https://example.com/brand.css"]}`. Without them the CSS stays (a still empty screen without a CSS choice loads the default screen template's); `400 SCREEN_CSS_INVALID` for a value a screen can't load. The create call below takes the same two fields.

## Step 4 — Creating a new node

```bash
NODE_ID=$(uuidgen)
curl -s -X POST "$BASE_URL/api/org/$ORG_ID/boards/$BOARD_ID/html-screen-nodes/$NODE_ID" \
  -H "x-token: $TOKEN" \
  -H "x-user-id: agent" \
  -H "Content-Type: application/json" \
  -d '{"chapterId": "'"$CHAPTER_ID"'", "cellName": "'"$CELL_NAME"'", "title": "<Screen Title>", "pages": ["<div>...</div>"]}'
```

## Step 5 — Define field data lineage

```bash
curl -s -X POST "$BASE_URL/api/org/$ORG_ID/boards/$BOARD_ID/nodes/events" \
  -H "x-token: $TOKEN" -H "x-user-id: agent" \
  -H "Content-Type: application/json" \
  -d '[{
    "id": "<event-uuid>", "eventType": "node:changed", "nodeId": "<NODE_ID>",
    "changedAttributes": ["meta.fields"],
    "meta": { "type": "HTML_SCREEN", "fields": [
      {"name": "status", "type": "String", "example": "confirmed", "mapping": "ActiveReservationView", "cardinality": "Single"}
    ] }
  }]'
```
