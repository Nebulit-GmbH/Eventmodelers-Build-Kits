---
name: scenario-coverage
description: Calculate how much of each slice's business logic its Given/When/Then scenarios cover, for one chapter (or all), check its business rules and scenarios, and store the result on the slice's specification node as `meta.data.coverage` — percentage, which scenarios cover each business rule, findings, the scenarios still missing, and the "I wonder what would happen if …" questions that uncover edge cases. The canvas shows it on the spec lane.
---

# Scenario Coverage

> **Before doing anything else**, invoke the `connect` skill — if not already connected — to resolve `TOKEN`, `BOARD_ID`, `ORG_ID`, and `BASE_URL`.

Prefer `mcp__eventmodelers__*` tools when available. Only the coverage value is written; scenarios, business rules, elements and slice status are never changed, unless the request explicitly asks for changes ("add these scenarios", "fix them"). Then make those changes first and check the result of them. A scenario you write uses only fields its elements have, unless the request asks you to add fields to the elements.

## Step 1 — Arguments

From `$ARGUMENTS` or the request: either **one specification lane** (a node id — check only the slice it belongs to) or a **chapter** (timeline title); neither given = every chapter. If a name matches several, ask.

The request may also give a `run` value and additional instructions. Follow the instructions, and keep the value for Step 6.

Judge every check anew: an earlier result stored on the node is replaced, never copied, even if nothing seems to have changed.

## Step 2 — Read the chapter

```
mcp__eventmodelers__get_slice_data { "boardId": "$BOARD_ID", "contextName": "<CHAPTER>", "projection": "fields", "format": "toon" }
mcp__eventmodelers__get_slice_data { "boardId": "$BOARD_ID", "contextName": "<CHAPTER>", "projection": "specs", "format": "toon" }
```

`fields` gives each slice's elements, fields and dependencies; `specs` gives its scenarios. Find each slice's specification node (the SCENARIO / spec-lane node of its column) with `get_nodes` (`type: "SCENARIO"`) — its id is where the result is written. A slice without one: skip it and say so.

## Step 3 — Check the business rules and scenarios, per slice

**Rules.** Every statement in `businessRules` (returned with the `specs` projection) needs a scenario, whatever section it stands in (rules, constraints, assumptions); only open questions do not. Take them one by one and leave none out. A rule is covered only by a scenario that would turn out differently if the rule did not exist: mentioning it in an error text is not enough, and a scenario rejected by another rule does not cover it.

**Scenarios may describe behaviour no business rule mentions.** That is fine: never report a scenario or a rejection just because no rule covers it. It does not work the other way round — a rule without a scenario is always a finding.

Report a finding (`hints`) only for a scenario that:

- uses a field its element does not have: compare every field in Given, When and Then with the element's own fields (`fields` projection), and name the element and the field. Do this for every scenario, including ones you wrote yourself. Noting it in your answer is not enough — it must be a hint,
- expects an outcome a written rule contradicts,
- states a reason its own data does not show ("ids are unique" while the ids differ),
- has a Given that a written rule makes impossible,
- has the same Given and When data as another scenario but a different outcome: the condition that decides it is not in the data (say which field is missing or unset),
- repeats what another scenario already shows,
- tests more than one thing: its outcome depends on two rules or behaviours at once, so a failure would not say which one broke (say which two).

**Events, for a read model slice only** (a read model and no command): report a connected event no scenario uses, and an event a scenario uses that is not connected. A slice with a command may use any event in a Given without a connection — never report that.

For every slice, report a rule too vague to check instead of guessing what it means.

## Step 4 — Use cases and percentage

Work out what the slice's logic has to do, from its command / read model / automation, fields, dependencies, the events involved and its business rules:

- the happy path(s) and meaningful variants of them,
- each business rule and every way the business would reject or alter the outcome,
- every distinct event outcome of a command; for a read model, each distinct projection behaviour (what appears, changes, disappears),
- the edge cases Step 5 finds whose outcome the model already decides. Do Step 5 before you calculate.

**Only meaningful scenarios count**, both as existing and as missing: would a domain expert care that this case behaves as specified? No framework or technical behaviour (null checks, type errors, malformed JSON, "field is empty" with no rule behind it), nothing that can never occur in the process.

`percentage = round(100 × covered meaningful use cases ÷ all meaningful use cases)`. A slice with no business logic to speak of (a pure pass-through) with one scenario is 100; with no use cases derivable, don't write a value — unless the request gave a `run` value: then always store a result, with `percentage` 0 and a hint saying why no use case can be derived. Don't round up to look good.

For every uncovered use case, and at least one for every uncovered rule, add an entry to `missing`: a short `title` and, where the model lets you say it, `given`, `when`, `then` (one short plain sentence each, in the model's vocabulary, concrete values only if the model has them). Each tests exactly one thing, with only the Given that this one thing needs. Max 10 of these entries, most important first; the questions of Step 5 come after them.

Add `elements` to every `missing` entry: the same scenario as elements of the model, so the board can create it in one click. `given`: the events that have happened; `when`: the command, or for a read model slice the read model that is queried; `then`: the resulting events or read models; `rejected`: the reason, instead of `then`, when the command is refused. Copy each title exactly as the `fields` projection gives it, spelling and capitals included. Name only elements that exist: if the scenario needs one that does not, leave it out here and say it in the prose.

## Step 5 — "I wonder what would happen if …"

The rules and scenarios show what somebody already thought of. Now look for what nobody did: go through the slice like a curious domain expert and ask "I wonder what would happen if …". Start from what is on the board, not from a generic list:

- **State:** each event of the chapter that touches the same thing: what if it has already happened, has not happened yet, or was undone (cancelled, returned, expired) before this step?
- **Again:** what if the same person does it twice, or does it again after it was undone or rejected?
- **Limits:** for each number, date or amount a rule decides on: what if it is exactly at the limit? What if the limit changes while something is already running?
- **Two at once:** what if two people want the same thing, or someone else changes it between looking at the screen and deciding?
- **Time:** what if it comes too late, too early, or the next step never comes?
- **Part of it:** what if only some of it applies: a part delivered, paid or returned?
- **Rules together:** what if two rules both apply and want different outcomes?
- **Read model:** what if there is nothing to show yet, events arrive for something already removed, or a later event contradicts what is shown?
- **Automation:** what if the work on its list was already done, is no longer wanted, or fails at the other side?

Keep a question only if all of these hold:

- it can really happen in this process, and you can say which events lead there,
- a domain expert would have to think about it, or a wrong answer would cost someone something,
- the answer could change the outcome of **this** slice. If another slice decides it, ask it there, once,
- no scenario, business rule or other `missing` entry answers it already,
- it is about the business, not technology (no timeouts, retries, null values, server failures).

Two good questions beat ten far-fetched ones: max 5 per slice, and none if none holds up. "What if the bike is reported stolen while it is rented?" is good for the return slice when the chapter has both events; "What if the customer enters a negative number?" is not.

Each question is an entry in `missing`, with the question as its `title`, starting with "What if". Then:

- **The model decides the outcome** (a rule or the flow leaves only one answer): an ordinary missing scenario, with `then` and `elements` as in Step 4. It counts as an uncovered use case in the percentage.
- **The model does not decide it:** fill `given` and `when`, and let `then` name the open decision with its plausible answers ("Open: is the return rejected, or accepted with a fee?"). In `elements` give only `given` and `when`, neither `then` nor `rejected`. Never pick an answer yourself, and leave it out of the percentage: an undecided question is not a gap in the scenarios.

If the request asks you to add a scenario whose `then` is open, the additional input given with it is the answer. Without an answer do not write the scenario: keep the question in `missing`.

## Step 6 — Store it

Once per spec node, after any change you made to its scenarios or rules:

```
mcp__eventmodelers__submit_coverage_report {
  "boardId": "$BOARD_ID",
  "nodeId": "<SPEC_NODE_ID>",
  "percentage": 78,
  "rules": [ { "rule": "A bike can only be rented once at a time", "scenarios": ["Reject a rented bike"] }, { "rule": "At most 3 rentals per customer", "scenarios": [] } ],
  "hints": [ { "scenario": "Reject a rented bike", "text": "It says the bike is rented, but its Given rents another bike." } ],
  "missing": [ { "title": "Reject a fourth rental", "given": "a customer has 3 rentals", "when": "they rent a fourth bike", "then": "the rental is rejected",
                 "elements": { "given": ["Bike Rented"], "when": "Rent Bike", "then": [], "rejected": "rental limit reached" } },
               { "title": "What if a customer rents again while an earlier rental is overdue?", "given": "a customer has a rental that is overdue", "when": "they rent another bike", "then": "Open: is the rental rejected until the bike is back, or accepted?",
                 "elements": { "given": ["Bike Rented", "Rental Overdue"], "when": "Rent Bike" } } ],
  "run": "<the value given with the request>"
}
```

Without MCP: `POST <BASE_URL>/api/org/<ORG_ID>/boards/<BOARD_ID>/nodes/<SPEC_NODE_ID>/coverage` with the same body, without `boardId` and `nodeId`.

- `rules`: every statement of the business rules with the titles of the scenarios covering it (none written: `[]`).
- `hints`: one plain sentence each; leave `scenario` out if it is not about one. Empty lists stay empty lists.
- `run`: the value given with the request, unchanged; leave it out if none was given.

Never write `data.coverage` with a node event: only this call records what the report was made from. Writing again replaces the old report. Call it your review, never proven.

## Step 7 — Report

**If the request says to post nothing in the chat, post nothing** — no summary, no table, no question. Otherwise:

For one lane: two or three sentences — the percentage, uncovered rules and findings, then the "What if" questions, open ones first. For a chapter: a `table` snippet (columns Slice · Coverage · Missing; slice as a link to its node), plus a one-line summary: slices rated, average, the lowest three, and the open "What if" questions most worth discussing (max 3). Always include a plain `text`.
