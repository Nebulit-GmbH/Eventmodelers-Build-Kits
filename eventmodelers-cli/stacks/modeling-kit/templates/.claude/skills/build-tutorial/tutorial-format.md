# The tutorial document (`eventmodelers-tutorial/1`)

```jsonc
{
  "$schema": "eventmodelers-tutorial/1",
  "id": "add-a-slice",                 // short slug; progress is kept per board and per id
  "title": "Add your first slice",
  "harnesses": [ { "id": "claude", "label": "Claude Code", "bin": "claude" } ],   // required; only used by steps that mention {harness.label}
  "steps": [ /* Step[] */ ]
}
```

## Step

| field | |
|---|---|
| `id` | unique within the tutorial (the same id may repeat only with different `when`) |
| `section` | heading above the title, e.g. `"Slice 1 of 3 · Place Order"`; consecutive steps with one section are grouped in the agenda |
| `title`, `body` | `body` is Markdown (bold, lists, `code`, `> quotes`) |
| `target?` | `string[]` of selectors, **first visible match is highlighted** |
| `check?` | the step turns green when the board shows it done |
| `manual?` | `true`: never move on by itself after the check passes (the person keeps typing) |
| `actions?` | "do it for me" buttons |
| `docs?` | `[{ label, href }]` with `href` `/documentation#<id>` or `/step-by-step#<id>` |
| `when?` | which runs the step belongs to: `agents` (true/false), `harness`, `harnessNot`, `unlessReady` ('cloud' · 'signedIn' · 'license'). Leave it out unless you really need variants. |

## `target` selectors

Plain CSS, tried in order. The app has these on purpose — **use only these or selectors you saw in the app**:

- Left rail: `[data-rail-key="views"]` · `home` · `slice` · `planning` · `contextmap` · `history` · `code` · `cockpit` · `storage` · `focuslayout`
- Palette: `button[data-element-type="COMMAND"]` (also `EVENT`, `READMODEL`, `AUTOMATION`), `button.chapter`, `button[title^="Add an HTML screen"]`, `button[title^="Define a bounded context"]`
- Wands: `button[title="1-click modeling"]`, `button[title="Auto-name slice from its elements"]`
- Top bar: `[title^="Search elements"]`, `[title="Save & export"]`, `[title^="Comments & Mentions"]`, `[title^="Prompts"]`, `button[aria-label^="Chat with the agent"]`, `[aria-label="Guided modeling"]`
- Grid: `.timeline-cell`
- By element title on the board: `node=Order Paid`
- In one slice's column: `slice=Pay Order|Pay for Order@1:<css>` (names tried in order, `@1` = column position when no name matches yet), and `…:cell:SPEC LANE`, `…:spec-add`

## `check`

`{ kind?, types, count, label, hint?, flag? }` — `label` is what the person has to do (shown until done); `hint` replaces the generated "what is missing" text.

| `kind` | done when |
|---|---|
| `count` (default) | the board holds `count` more nodes of `types` than when the tutorial started (types are ReactFlow `type` or element type: `COMMAND`, `EVENT`, `READMODEL`, `timeline`, `spec_node`, `SLICE_BORDER`, `HTML_SCREEN`, `context_node`) |
| `titled` | `count` of those nodes carry a title |
| `withFields` | `count` of those elements have a named field |
| `complete` | `count` read models whose fields all come from upstream (information completeness) |
| `scenarios` | `count` scenarios inside `spec_node`s |
| `columns` | the widest chapter has `count` columns |
| `htmlFilled` | `count` HTML screens have markup |
| `contexted` | `count` chapters are assigned to a context |
| `flag` | the environment flag `flag` is true (`cloud`, `signedIn`, `license`, `onBoard`) |

`count` is cumulative within one kind and type: "by this step there are 2 commands" (+ what the board had before).

## `actions`

Each `{ label, do, … }`:

- `{ do: "click", target: [selectors], then?: [selectors], select?: [selectors], missing?: "what to tell the person" }`
- `{ do: "copy", text }` — copies text; `{boardId}` is filled in
- `{ do: "open", href, newTab? }` · `{ do: "next" }` · `{ do: "view", view }` (`highlevel`, `data`, `gdpr`, `security`, `feature`, `change`, `impact`, `open-questions`, `duplicates`, `default`) · `{ do: "newBoard" }` · `{ do: "cloud" }`

## Minimal example

```json
{ "$schema": "eventmodelers-tutorial/1", "id": "first-command", "title": "Your first command",
  "harnesses": [ { "id": "claude", "label": "Claude Code", "bin": "claude" } ],
  "steps": [
    { "id": "intro", "section": "Welcome", "title": "Add a command in two minutes", "body": "You will place a **command** and name it. Press **Next**." },
    { "id": "place", "section": "Command", "title": "Place a command", "body": "Click **COMMAND** in the palette, or let me do it.",
      "target": ["button[data-element-type=\"COMMAND\"]"],
      "actions": [ { "label": "Place it for me", "do": "click", "target": ["button[data-element-type=\"COMMAND\"]"] } ],
      "check": { "types": ["COMMAND"], "count": 1, "label": "A command is on the board" } },
    { "id": "name", "section": "Command", "title": "Name it", "body": "Type a name in the present tense, for example **Place Order**.", "manual": true,
      "check": { "kind": "titled", "types": ["COMMAND"], "count": 1, "label": "The command is named" } }
  ] }
```
