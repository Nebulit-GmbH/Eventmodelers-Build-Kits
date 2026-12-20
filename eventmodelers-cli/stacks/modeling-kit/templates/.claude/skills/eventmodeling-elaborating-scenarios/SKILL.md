---
name: eventmodeling-elaborating-scenarios
description: "Step 7 of Event Modeling - Elaborate scenarios using Given-When-Then format. Specify behavior of commands and views. Each spec tied to exactly one command or view. Use after defining systems and boundaries. Do not use for: architectural validation (use eventmodeling-validating-event-models) or verifying field completeness across the model (use eventmodeling-checking-completeness)."
allowed-tools:
  - AskUserQuestion
  - Write
  - Bash
---

# Elaborating Scenarios

> **Before doing anything else**, invoke the `connect` skill — if not already connected — to resolve `TOKEN`, `BOARD_ID`, `ORG_ID`, and `BASE_URL`. Do not proceed until it has completed. Consult `learn-eventmodelers-api` only if you need to look up a specific endpoint or field this file doesn't cover — don't load it eagerly.

This step applies the shared element rules in **`eventmodeling-core-rules`** — read it once per session if you haven't already; it defines what a COMMAND/EVENT/READMODEL/SCREEN/AUTOMATION is, how each is named, and the anti-patterns to reject, so this step doesn't restate them.

Prefer `mcp__eventmodelers__*` tools when available (registered by the `connect` skill) — the curl blocks below are the fallback for sessions without MCP connected.

## Examples Are the Scenario — Non-Negotiable

**A scenario without concrete example values is not a scenario.** The element names in
`given`/`when`/`then` only say *which* facts are involved; the example values say *what* happened
and *why* the outcome follows — they are the actual specification, and the only thing a generated
test can assert against. Every value **essential to the scenario** — the ones the rule decides on
and the ones that tie the steps together — is filled in as `fields: [{name, example}]` on the
step it belongs to (`given` events, the `when` command, `then` events, `context`/`then` read
models, storyline beats), and list read models carry their expected rows in `examples` (or
`expectEmptyList: true`). Never post a scenario, never report one done, and never mark this step
complete while an essential value is missing. Details: "Fill the values essential to the scenario"
below.

## GWT vs. Storyline — Decision Rule

A GWT scenario asserts one isolated transition (one precondition → one action → one outcome). A
storyline instead narrates one use case as an ordered sequence of **beats**, walking the *same*
element (usually a read model) through multiple states in one flow — something no single GWT can
express.

**Commands: always GWT.** A command has no state progression to narrate — it validates one
input against one state and either succeeds or is rejected. Never write a storyline for a command.

**Read models: storyline when the read model goes through a series of clear state transitions
driven by events; GWT otherwise.** Decide this **per read model**, not once for the whole pass:
does replaying this read model's actually-connected event(s) more than once produce an interesting
accumulated/changed state worth narrating? A single event type recurring with different data counts
just as much as a multi-event lifecycle — e.g. `AccountFunded($40)` then `AccountFunded($70)`
walking a balance from $40 to $110 is a genuine storyline driver. **Todo lists are a prime
candidate**: an item appears when opened and disappears when completed, which is exactly the kind
of state progression a storyline is for — as is any read model whose rows accumulate, update, or
get removed across a sequence of events (balances, counters, statuses). Yes → storyline. No →
GWT-only. Make this call before drafting any payload — a batch pass that reuses one schema for
every command *and* every read model is a sign the per-read-model judgment got skipped.

Even where a read model gets a storyline, still write GWTs for the specific scenarios the
storyline doesn't cover — validation failures, cross-context sourcing, or any transition outside
the narrated flow. Storyline and GWT are complementary, not exclusive: the storyline covers the
narrated lifecycle, GWT covers everything else about that read model.

**Example** — a customer-activation walkthrough of a Todos read model:
1. **Beat 1** — Todos read model, empty.
2. **Beat 2** — after `CustomerRegistered`, Todos shows one entry ("activate your account").
3. **Beat 3** — after `CustomerActivated`, Todos is empty again (todo completed and removed).

A storyline threads all three beats into one walkthrough; three separate GWTs could each assert one
transition but not the lifecycle.

## Business Rules — General Context, Scenarios Are Stronger

A slice's spec lane can carry **general business rules** (`businessRules`, markdown — the brown "Rules" row on the board; `get_slice_data` returns it with the `specs` projection). Read them before elaborating: they tell you the intent and the rules the scenarios must show.

- **The scenarios are the specification.** Rules are general; GWT scenarios give the concrete examples, with real events, commands and values, and that is what generated code and tests follow. Never leave a rule living only as prose.
- **Every rule needs at least one scenario that illustrates it** — preferably the success case plus the boundary or rejection case that proves the rule (an `expectError` scenario for a prohibition, a value on each side of a limit).
- **Where a scenario and a rule disagree, the scenario wins** — but don't resolve it silently: tell the user (or post a comment) that the rule text and the scenario differ, so one of them gets corrected.
- A scenario that exercises behaviour no rule mentions is fine, but if it looks like an unwritten rule, point it out.
- Don't copy rules into `contextNote` and don't write rule text yourself unless asked to: the rules row belongs to the business.

## Notes — Last Resort Only

A scenario can carry a `contextNote` (markdown), and a storyline can hold note beats
(`{type: "STORYLINE_NOTE", refId: "", note: "…"}`). **Notes are only for what cannot be expressed
with events and the other elements.** Before writing one, ask: could this be a `given` event, a
`context` read model, a field example on the command, or a `then` outcome? If yes, model it that
way — a scenario that tells its story in a note instead of in events is incomplete, and code
generated from it can't test what's only in prose.

Legit uses: a condition outside the system ("the payment provider is in maintenance"), a business
assumption or regulation behind the case, why the case matters, a time gap between storyline beats
("14 days later"). Not legit: "the customer has already ordered twice" (→ `given` events), "the
cart total is 120 €" (→ field examples), "an email is sent" (→ a `then` event), restating the
title. Most scenarios need no note; keep any note to a few lines.

### A note never replaces examples — no empty steps (legacy sources especially)

A scenario lives by its examples; the note sits on top. **Never** post a scenario whose rule is
only in the note while its steps are bare. The typical failure — seen on a legacy analysis:
`contextNote: "CAR: parkingFee 14.00, independent of time of day or Sunday"`, `given` empty,
`when: ReportLostTicket` with no values, `then: LostTicketFeeCharged` with no values. The note
holds the whole rule; the scenario asserts nothing. Model it as:

- the state the rule reads (`parkingFee: 14.00`) → a `given` event that established it, or a
  `context` read model with that row — never the note;
- the `when` command with the values the rule decides on and its linking id;
- the `then` event/read model with the asserted outcome (`fee: 14.00`, same id).

**"Examples" means fields with example values** — `fields: [{name: "parkingFee", example: "14.00"}]`
on the step's element, nothing else. Values written into the title, description, `contextNote` or
any other prose are not examples, and an element with no field carrying an `example` counts as
empty. If the element has no field for the value, add the field first, then give it the example.

Rules: **a `given`/`context` is never left empty when the rule depends on prior state** (empty only
for an input the business refuses outright, or a first-ever action, and then the title says so);
**a command or `then` step is never posted without its essential values**. Facts mined from legacy
code comments, fixtures or tests ("CAR: …", "independent of Sunday") are example values — put them
on the steps, and keep in the note only the generalisation the values can't show ("same fee at any
time of day or Sunday").

### Fill the values essential to the scenario — mandatory

The goal is not to fill every field, but every value **the scenario depends on**: change one of
them and the outcome changes, or the steps no longer belong together. Essential are:

- **the values the rule decides on** — the dates of an expiry rule, the wrong token, the outcome
  `Unclear` that routes a check into review, the second registration's duplicate email;
- **the ids linking the steps** — the same `customerId` in the given events, the command and the
  outcome, so it is clear they are about the same thing;
- **the asserted outcome** — the `then` event's or read model's values that the scenario expects
  (the `status: Rejected` and its reason, the row that appears in the list).

**Leave every other field empty — that is best practice, not laziness.** The empty fields are
what make it clear which data is relevant: a reader sees at a glance that this case turns on the
dates and the token, not on the name, address or phone number. Padding every step with every field
buries the values that carry the rule. The test for the result: someone reading only the filled
values can tell why the outcome follows. A
scenario whose essential values are missing is incomplete, even when a note explains the
situation: the fields are the specification, the note is not.

The values are what make the rule visible and testable. For an expiry rule, the dates go into the
fields — `CustomerRegistered.registeredAt: 2026-10-12`, `ConfirmEmail.confirmedAt: 2026-10-13` —
not into a note saying "registered on 2026-10-12, confirms on 2026-10-13". Keep ids consistent
across the steps of one scenario (the same `customerId` in every given event, the command and the
outcome), and pick values that sit on the interesting side of the rule (one day past the limit, not
a vague "long ago").

Read the elements' field names once (`get_nodes` with `projection: "fields"`, scoped by
`chapterId`) and pick the essential ones per scenario from that. If a value the rule depends on has no field on any element (e.g. the expiry rule needs a
timestamp no event carries), add that field to the element — don't move the value into the note.

### Storyline data shape

```json
{
  "id": "<uuid>",
  "title": "Customer activation walkthrough",
  "description": "Optional narrative summary",
  "layout": "horizontal",
  "beats": [
    { "instanceId": "<uuid>", "refId": "<readmodel-node-id>", "type": "READMODEL", "title": "Todos", "exampleMode": "list", "expectEmptyList": true, "examples": [] },
    { "instanceId": "<uuid>", "refId": "<event-node-id>", "type": "EVENT", "title": "CustomerRegistered" },
    { "instanceId": "<uuid>", "refId": "<readmodel-node-id>", "type": "READMODEL", "title": "Todos", "exampleMode": "list", "examples": [{"task": "Activate your account"}] },
    { "instanceId": "<uuid>", "refId": "<event-node-id-2>", "type": "EVENT", "title": "CustomerActivated" },
    { "instanceId": "<uuid>", "refId": "<readmodel-node-id>", "type": "READMODEL", "title": "Todos", "exampleMode": "list", "expectEmptyList": true, "examples": [] }
  ]
}
```

- `layout`: `"horizontal"` or `"vertical"` — how the beats are laid out in the storyline editor.
- Each beat has an `instanceId` (unique per beat, even when the same `refId` repeats — this is what
  lets the *same* element, like the Todos read model above, appear multiple times across the
  walkthrough, once per state) and a `refId` (the board node this beat walks through).
- **Beat order rules** (the same ones the storyline editor enforces): the first beat is a
  READMODEL; after a READMODEL comes an EVENT (or several); after an EVENT comes another EVENT or a
  READMODEL. Beats are only READMODEL or EVENT — no COMMAND, SCREEN or other types. Every `refId`
  must be on the same timeline.
- `isError` marks a beat as an alternate/error branch off the previous beat.
- A note beat (`type: "STORYLINE_NOTE"`, `refId: ""`, markdown in `note`) may sit anywhere and is
  skipped by the order rules — see "Notes — Last Resort Only" above before adding one.
- `fields`, `expectEmptyList`, `exampleMode`, `examples` are set **per beat** — a list READMODEL beat
  carries its own expected rows (or `expectEmptyList: true`), so every intermediate state is
  asserted, not just "not empty". This is storyline-only: in a GWT scenario the same data goes on
  the scenario, never on the `then` step (see Step 4b).

Post storylines via `POST .../timelines/:tl/columns/:col/storylines` (see `learn-eventmodelers-api`
for the full endpoint contract) — the same auto-create-if-missing SCENARIO spec node scenarios use,
in a sibling `meta.storylines` collection.

## Interview Phase (Optional)

**When to Interview**: Skip if the user has already specified: scenario coverage depth (happy path + validation + state violations), known edge cases to include, and stakeholders available for review. Interview when coverage goals are unclear or edge cases haven't been identified.

### Critical Questions

1. **Scenario Depth & Coverage Goals** (Impact: Determines scope—happy path only vs. comprehensive coverage)
   - Question: "How comprehensive should scenario coverage be? (A) Happy path + basic validation, (B) All command variations, (C) Comprehensive including edge cases and error paths"
   - Why it matters: Affects time investment and implementation complexity; production code needs (C), design validation might use (A) or (B)
   - Follow-up triggers: If (C) → ask "How many scenarios per command is reasonable?"; if (A) → clarify MVP vs. production distinction

2. **Known Edge Cases & Business Rules** (Impact: Ensures critical scenarios aren't missed)
   - Question: "What specific edge cases or business rules are critical to test? (e.g., 'order cancellation within 24 hours', 'payment decline recovery')"
   - Why it matters: Business rules often generate overlooked scenarios; edge cases reveal missing events
   - Follow-up triggers: For each rule → ask "What scenarios demonstrate this rule? What happens when it's violated?"

3. **Testing & Automation Strategy** (Impact: Shapes scenario detail and executable format)
   - Question: "Will these scenarios be: (A) Automated tests, (B) Manual QA reference, (C) Documentation only?"
   - Why it matters: Automated tests need precise Given/When/Then; documentation can be more narrative
   - Follow-up triggers: If (A) → ask about test framework; if (B) → ask about QA process

4. **Stakeholder Review & Validation** (Impact: Determines who validates business logic correctness)
   - Question: "Who will review and validate scenarios? (A) Product Owner, (B) QA/Tester, (C) Multiple roles, (D) Engineering only?"
   - Why it matters: Multi-role review catches business logic errors; single role may miss perspective
   - Follow-up triggers: If (A) only → ask "Will PO have time for detailed review?"; if (C) → plan review workshop

Follow **`eventmodeling-interview-protocol`** to run this interview and record its findings — label this step "**7. Scenarios** (`eventmodeling-elaborating-scenarios`)". Findings should cover: coverage goals, critical edge cases, business rules requiring scenarios, testing strategy, review/validation plan, and the key scenario specifications themselves (GWT format for critical commands and views).

Scenarios are done, but the model is not yet ready for implementation — Steps 8–11
(Completeness, Validation, Slicing, Documentation) still follow. Proceed to Step 8
(`eventmodeling-checking-completeness`).

---

## Workshop Facilitation Guide

**Context**: Scenarios are created in a collaborative workshop with multiple stakeholders. Use this approach for rapid, real-time scenario creation:

### Before the Workshop

**Participants** (required roles):
- **Product Owner/Domain Expert**: Knows business rules, priorities, edge cases
- **Developer**: Technical feasibility, implementation concerns
- **QA/Tester**: Test coverage, edge cases, error scenarios
- **Facilitator**: Keeps pace, ensures shared understanding, captures scenarios

**Setup**:
- Whiteboard or collaborative tool (Miro, Figma, etc.)
- Sticky notes or digital cards for scenarios
- Previously completed steps: Events timeline and system boundaries
- Timer for time-boxing per command/view

### During Workshop (Per Command/View)

**Rapid Cycle** (15-20 min per command):
1. **Happy Path First**: "What's the normal success case?" (Product Owner leads)
   - Facilitator writes scenario live
   - All roles review in real-time
   - Adjust based on feedback

2. **Validation Failures**: "What could go wrong with inputs?" (Developer/QA)
   - Common: invalid format, missing fields, invalid references
   - Quick scenarios, add to board

3. **State Violations**: "What if system is in wrong state?" (Domain Expert)
   - Example: "Can't confirm if already confirmed"
   - These are business rules, often overlooked

4. **Alternative Paths**: "Are there other ways this could work?" (Product Owner)
   - Different paths through the same command
   - Different outcomes based on business logic

5. **Error Handling**: "What if external systems fail?" (Developer)
   - Payment decline, inventory unavailable
   - Recovery/retry scenarios

6. **Compensation**: "Can this be undone?" (Domain Expert)
   - Cancellation, reversal, refund flows
   - Often reveal missing events

**Review Style**:
- Each scenario read aloud by facilitator
- Quick check: "Is this right?" (Everyone nods or speaks up)
- Move forward—don't perfect, iterate later
- Target: 3-5 scenarios per command, 10-20 minutes per command

### Multi-Role Review

As scenarios are written, ensure each role checks:
- **Product Owner**: "Is this the right business behavior?"
- **Developer**: "Can we implement this? Need system state? Edge cases?"
- **QA**: "Can we test this? Is it clear enough?"
- **Facilitator**: "Do we have enough detail for coding?"

### Common Workshop Mistakes to Avoid

 **Perfectionism**: Don't spend 30 minutes on one scenario. Capture and move.
 **Missing roles**: One person can't represent all perspectives.
 **Too technical**: Use domain language, not code. Adjust in implementation.
 **Incomplete givens**: "Given an order" is too vague. Specify state.
 **Unclear events**: Every scenario must show what event is produced (or why not).

### Tips for Rapid Creation

 **Use templates**: Have sticky note templates with Given/When/Then pre-printed
 **Parallel work**: Different people write different scenarios simultaneously
 **Capture edge cases**: When someone says "What if...?" → immediately capture as scenario
 **Reference past decisions**: Point to event timeline and boundary diagrams
 **Record decisions**: Why did we choose this behavior? (Helps implementers later)

## Scenario Types

**Do not reduce scenarios to a simple good-case / bad-case pair.** For each command, ask the questions below and write a scenario for every answer that the business case supports. Which types apply and how many scenarios each type generates is always determined by the domain — not by a fixed count or a static rule.

| # | Type | Question to ask |
|---|------|----------------|
| 1 | **Happy Path** | "What is the normal success case?" |
| 2 | **Validation Failure** | "What input does the *business* refuse?" (e.g. a booking date in the past) — not schema checks like missing/malformed fields |
| 3 | **State Violation** | "What if the system is in a state that makes this command invalid?" |
| 4 | **Duplicate Action** | "What if someone performs this business action again on something already in that state?" (e.g. resolving an already-resolved todo) — never a re-sent or colliding id |
| 5 | **Alternative Path** | "Are there different valid outcomes depending on context?" |
| 6 | **External Failure** | "What if an external system or scheduler fails during this command?" |
| 7 | **Compensation** | "Can this be undone or reversed? What triggers the cleanup?" |

Work through each question with the domain in mind. If the answer is "that situation cannot occur in this business" then no scenario is needed for that type — but that judgment must come from the domain, not from a desire to write fewer scenarios.

**Scenarios specify business rules, not technical guarantees.** Every rejection must name a rule a domain expert would recognise and could argue about ("a closed day takes no new todos"). Do not write scenarios for: duplicate or colliding ids, retries/idempotency of the same request, missing or malformed required fields, type/format checks, or infrastructure failures — the implementation handles those and they say nothing about the domain. Rules the brief states explicitly (e.g. "adding on a closed day is rejected") are the core of the coverage and must all be present.

**`errorDescription` is domain language** — the reason as a user would read it ("Day is already closed"), never an id, a placeholder or a truncated example value.

## Workflow

### 0. Decide GWT vs. storyline for every READMODEL — before drafting any scenario payload

Apply the decision test from "GWT vs. Storyline — Decision Rule" above to every READMODEL on the
board (or in scope). Produce a visible artifact — one line per READMODEL, "yes → storyline" or
"no → GWT-only" with a one-clause reason — before writing the first scenario payload, not as a
checklist review after. Deciding this list up front is what stops a batch pass from silently
collapsing into one reused schema for every command and read model alike.

For each command and view, write scenarios in Given-When-Then format:

The full worked example set for every category below (command scenarios, state validation, view scenarios, list-type views, error paths, compensation) lives in `references/examples.md` — one compact example per category is shown here.

### 1. Command Scenarios (Given-When-Then)
Specify command behavior:

```
Scenario: Create order successfully
Given a customer with ID "cust-123"
And products exist with IDs ["prod-1", "prod-2"]
When the customer creates an order with items:
    | productId | quantity | unitPrice |
    | prod-1    | 2        | 50.00    |
Then the order should be created with status "Draft"
And an "OrderCreated" event is produced with orderId, customerId, items, total, status

Scenario: Reject order with invalid customer
Given a customer ID "invalid-cust" that doesn't exist
When the customer tries to create an order
Then the command should be rejected, reason "Customer not found"
And no event is produced
```

### 2. Command Scenarios - State Validation
Specify how stream state affects command:

```
Scenario: Confirm order in Draft state
Given an order "order-456" in Draft state, OrderCreated event exists
When the customer confirms the order with payment method "card"
Then an "OrderConfirmed" event is produced with orderId, paymentMethod, confirmedAt

Scenario: Reject confirming already-confirmed order
Given an order "order-456" in Confirmed state, OrderConfirmed event already exists
When the customer tries to confirm the order again
Then the command should be rejected, reason "Order already confirmed"
```

### 3. View Scenarios (Given-When-Then)
Specify how read models display data. Use a `When` query when the result depends on how the view is asked (parameters, time); drop the `When` when the scenario only shows how event data is projected. Events belong in `Given`, never in `When`:

```
Scenario: Display order after creation
Given an OrderCreated event with orderId, customerId, items, total
Then the view should display Order ID, Status "Draft", Total, Items, Created

Scenario: Accumulate payment information
Given OrderConfirmed (status=Confirmed) and PaymentAuthorized (paymentId, authCode) events processed
Then the view should accumulate Payment ID, Auth Code, Payment Status "Authorized"
```

### 3b. List-type Read Model Scenarios
Specify expected rows and empty-list intent when the THEN readmodel is a list (`listElement: true`):

```
Scenario: Products list shows all created products
Given a ProductCreated event with name "Shoes", index "0"
Then the list should contain: | name | index | ... | Shoes | 0 | ... |

Scenario: Products list is empty after last item is deleted
Given a ProductDeleted event for the last remaining item
Then the list should be empty

Scenario: Price after 4 hours on a Saturday (outcome depends on the query)
Given a TicketRequested event, Saturday 10:00, ticketId T-004217
When the TicketInformation view is queried at Saturday 14:00 for T-004217
Then the view shows amount 6.00
```

### 4. Error Path Scenarios
Specify how system handles failures:

```
Scenario: Handle declined payment
Given an order "order-001" in Confirmed state
When the payment gateway declines the card
Then a PaymentFailed event is produced with orderId, reason, timestamp

Scenario: Allow retry after payment failure
Given a PaymentFailed event exists, order status is still "Confirmed"
When customer retries payment
Then the new AuthorizePayment command is accepted
```

### 5. Compensation Scenarios
Specify rollback/cancellation flows:

```
Scenario: Cancel order in Draft state
Given an order "order-555" in Draft state, only OrderCreated event exists
When customer cancels the order with reason "Changed mind"
Then an OrderCancelled event is produced with orderId, reason, cancelledAt

Scenario: Trigger compensation on cancellation
Given an order in Confirmed state, PaymentAuthorized event exists
When OrderCancelled event is produced
Then a RefundPayment command should be automatically triggered
And RefundInitiated event should follow
```

## Output Format

There is no markdown-document output for this step — the deliverable is the scenarios posted directly to the board's spec cells (see "Post Scenarios to Board" below), using the same command/view/list/error/compensation scenario shapes already illustrated in the Workflow section above (§1–5). Group scenarios under their command or view exactly as shown there; there's no separate presentation format to produce first.

## Post Scenarios to Board

After designing all scenarios, post them to the board using the timeline/column API. Do this for every command and view that has scenarios.

### Step 1 — Identify the target timeline and column

Fetch all CHAPTER nodes to find the timeline — ids and titles only, so `projection: "line"` (without it every chapter's full grid comes back).

**Prefer MCP:**
```
mcp__eventmodelers__get_nodes { "boardId": "<BOARD_ID>", "type": "CHAPTER", "projection": "line" }
```

**Fallback (no MCP):** see `references/api-fallback.md` — "Post Scenarios to Board — Step 1: Identify the Target Timeline and Column".

If there is more than one chapter, ask the user which timeline to target.

**Scenarios go on the original node, never on a linked copy.** If the COMMAND/READMODEL you are specifying has `meta.linkedTo` (it is a copy), resolve to the origin node (the one without `linkedTo`), and use the origin's timeline and column for `add_scenario`/`POST .../scenarios`. A copy's column gets no spec node of its own; the origin's column holds the one spec for that fact. If the origin sits on another timeline, post there. The same applies to storylines.

For each command or view being specified, find its column: `mcp__eventmodelers__get_board_outline { "boardId": "<BOARD_ID>", "chapterId": "<TL>" }` lists every column (`columnId`, index) with the nodes in it — take the column whose node list holds that COMMAND or READMODEL. If the user named the slice, find the SLICE_BORDER node with that title (`get_nodes { "type": "SLICE_BORDER", "name": "<slice title>", "projection": "line" }` gives its id) or its column in the outline to get the `colId`. (REST fallback: `GET .../nodes/$TL?projection=cells` → `{rows, columns, cells}`; find the cell whose `nodeId` is the COMMAND/READMODEL and take its `colId`.)

### Step 2 — Load valid step elements

For each target timeline, call spec-info to discover the node IDs that may appear in given/when/then.

**Prefer MCP:**
```
mcp__eventmodelers__get_spec_info { "boardId": "<BOARD_ID>", "timelineId": "<TL>" }
```

**Fallback (no MCP):** see `references/api-fallback.md` — "Post Scenarios to Board — Step 2: Load Valid Step Elements".

Build a lookup map: `title (lowercase) → { id, type }`. Use this to resolve scenario step names to node IDs.

### Step 3 — Resolve step IDs

For each scenario step (given/when/then items), match the step title against the spec-info lookup. If a title matches unambiguously, use that node's `id`. If a title is ambiguous or unmatched, log it and skip that step item rather than failing — the scenario can still be posted with fewer steps.

See `learn-eventmodelers-api` for the full step item format, scenario object shapes, and edge cases (SPEC_ERROR, multiple spec rows).

### Step 4 — Post all scenarios for a column in one call

Group all scenarios for the same column and post them as an array. The SCENARIO spec node is created automatically — no pre-creation needed.

**Prefer MCP:**
```
mcp__eventmodelers__add_scenario {
  "boardId": "<BOARD_ID>", "reason": "<type>(<origin>): <why>",
  "timelineId": "<TL>",
  "columnId": "<COL>",
  "scenarios": [...scenario objects, same shape as below...],
  "compact": true
}
```
Pass `compact: true` — you already hold every scenario object you sent, so the response only needs to confirm `{added, scenarioCount, isNewNode}`, not echo all of them back. Same for `add_storyline`. Across a full pass posting scenarios for every command and read model column, this is the bulk of the step's response tokens.
`given`/`when`/`then` are arrays of `{id, title?, type?, ...}` objects — **not** bare nodeId strings (this differs from the raw REST body shown in the fallback below). The examples in Steps 4b/4c/§Rejection already use this object shape; pass them straight through as the `scenarios` array. **A state-view scenario (`then` = READMODEL) gets a QUERY as its `when` whenever the outcome depends on how the view is asked** — a query time, an id, a filter, a computed result like a price after 4 h. Leave `when` empty only when the scenario just shows how event data ends up in the view and no query parameter matters. The query carries the parameters the read model is asked with (`ticketId`, the time of the query, …) as `fields` with example values; the situation ("queried 4 h after entry") is expressed by those values, not by a `contextNote`. When a query matters, an empty `when` with the query only described in the note is incomplete. `when` holds a single inline object that is **not** a board node: `{"id": "<generated-uuid>", "type": "QUERY", "title": "...", "fields": [{"name": "...", "example": "..."}]}`. Same server-side rules apply either way (see below).

**Fallback (no MCP):** see `references/api-fallback.md` — "Post Scenarios to Board — Step 4: Post All Scenarios for a Column in One Call".

**Rules enforced by the server (do not pre-validate — let the server reject):**
- `given`: EVENTs only
- `when`: at most one COMMAND; for a `then` with a READMODEL it holds the inline QUERY (see below) when the outcome depends on the query, otherwise empty — never a note standing in for a query that matters
- `then`: EVENTs only OR exactly one READMODEL — never mixed
- All step node IDs must belong to the same timeline

### Step 4b — List-type readmodel scenario fields

When `then` contains a READMODEL whose `listElement` property is `true` — set on the node when it was created, per `eventmodeling-core-rules`'s READMODEL section and `eventmodeling-identifying-outputs`/`eventmodeling-designing-automation-chains` — add two fields **at the scenario level** (not inside `then`). Setting `examples`, `exampleMode` or `expectEmptyList` on the `then` step is not supported — the board never reads it, and the API rejects it with `SCENARIO_STEP_LIST_EXPECTATION_UNSUPPORTED`:

**`examples`** — one object per expected row, keyed by the readmodel's snake_case field names. Without this the spec node renders with no expected output and the scenario is unverifiable.

**`expectEmptyList: true`** — when the expected result is an empty list (e.g. after a delete). Do not leave `examples: []` without this flag — an empty array alone is ambiguous ("no data provided yet" vs. "intentionally empty").

Non-empty list scenario:
```json
{
  "id": "<uuid>",
  "title": "Products list shows created items",
  "given": [{"id":"<eventNodeId>","title":"ProductCreated","type":"EVENT"}],
  "when":  [],
  "then":  [{"id":"<readmodelNodeId>","title":"ProductList","type":"READMODEL"}],
  "examples": [
    { "name": "Shoes",    "index": "0", "family_id": "22222..." },
    { "name": "Clothing", "index": "1", "family_id": "33333..." }
  ]
}
```

Empty list scenario:
```json
{
  "id": "<uuid>",
  "title": "No products remain after deletion",
  "given": [{"id":"<eventNodeId>","title":"ProductDeleted","type":"EVENT"}],
  "when":  [],
  "then":  [{"id":"<readmodelNodeId>","title":"ProductList","type":"READMODEL"}],
  "expectEmptyList": true,
  "examples": []
}
```

### Step 4c — Error/rejection scenarios

When a scenario represents a command being **rejected** (validation failure, state violation, or business rule rejection), set two fields **at the scenario level**:

**`expectError: true`** — signals that the command should be rejected and no event is produced. Set this for every failure/rejection scenario.

**`errorDescription`** — a short human-readable description of the expected error or rejection reason (e.g. `"reservation date is in the past"`, `"reservation already confirmed"`). Do not leave this empty when `expectError` is `true`.

When `expectError` is `true`:
- `then` must be `[]` — no events are produced on rejection
- `when` contains the COMMAND being rejected
- `given` contains any prerequisite EVENTs needed to establish the wrong state (may be empty for an input the business refuses)
- Do **not** set `expectEmptyList` — that flag is only for list READMODELs

Rejection scenario example:
```json
{
  "id": "<uuid>",
  "title": "Reject a reservation for a date in the past",
  "expectError": true,
  "errorDescription": "reservation date is in the past",
  "given": [],
  "when": [{"id": "<commandNodeId>", "title": "Reservation Command", "type": "COMMAND",
            "fields": [{"name": "reservationId", "example": "r-123"}, {"name": "date", "example": "2026-10-12"}]}],
  "then": [],
  "examples": [],
  "expectEmptyList": false
}
```

State-violation rejection (given events establish the wrong state):
```json
{
  "id": "<uuid>",
  "title": "Reject confirming an already-confirmed reservation",
  "expectError": true,
  "errorDescription": "reservation already confirmed",
  "given": [{"id": "<eventNodeId>", "title": "ReservationConfirmed", "type": "EVENT",
             "fields": [{"name": "reservationId", "example": "r-123"}, {"name": "confirmedAt", "example": "2026-10-12"}]}],
  "when": [{"id": "<commandNodeId>", "title": "Confirm Reservation", "type": "COMMAND",
            "fields": [{"name": "reservationId", "example": "r-123"}]}],
  "then": [],
  "examples": [],
  "expectEmptyList": false
}
```

### Step 5 — Report back

After posting, tell the user:
- How many scenarios were posted successfully (per command/view)
- Any scenarios skipped due to duplicate title or unresolvable step IDs
- The `specNodeId` of each spec node created or updated

---

## Quality Checklist

**Per command — all 7 scenario types considered (skip only with explicit reason):**
- [ ] **Happy Path** — normal success case written
- [ ] **Validation Failure** — invalid/missing input rejected (or marked N/A with reason)
- [ ] **State Violation** — command issued in wrong system state (or marked N/A with reason)
- [ ] **Duplicate Action** — second issuance after success handled (or marked N/A with reason)
- [ ] **Alternative Path** — different valid outcomes captured (or marked N/A with reason)
- [ ] **External Failure** — external system failure handled (or marked N/A with reason)
- [ ] **Compensation** — reversal/undo flow written (or marked N/A with reason)

**No command has only 2 scenarios unless all other types were reviewed and found inapplicable.**

**Per read model — this is a separate, equally mandatory pass, not an afterthought of the command pass above:**
- [ ] **Essential example values filled (blocking — no exceptions)** — every value the rule decides on, the ids linking the steps and the asserted outcome carry a concrete `example` on their step; every other field left empty, so it is clear which data is relevant; a scenario whose values only appear in its note is not done
- [ ] **No bare steps (blocking)** — no scenario has an empty `given`/`context` while its rule depends on prior state, and no `when` command or `then` step without its essential values; a rule that lives only in the `contextNote` is moved onto the steps
- [ ] **Business rules illustrated** — if the slice has `businessRules`, every rule is shown by at least one concrete scenario (success and the rejection/boundary case), and any scenario-vs-rule conflict was reported, not silently resolved
- [ ] **Notes carry nothing an element could** — every `contextNote` and note beat holds only background no event, command field or read model can express; anything else is moved into `given`/`when`/`then`/`context` and the note removed
- [ ] **Every READMODEL on the board has at least one view scenario** — GWT (`given`: source EVENTs, `when`: empty, `then`: the READMODEL) or a storyline. A model with dozens of command scenarios and 0 read-model scenarios is not a complete Step 7 — it's easy to walk away thinking coverage is thorough because the command side looks exhaustive, so check the read-model side explicitly before reporting this step done.
- [ ] **Population scenario** — the view shows correct data after its source event(s)
- [ ] **Removal/update scenario, where applicable** — a row disappears or changes (`expectEmptyList: true` for list-type views) after an event that supersedes it (expiry, return, archival, withdrawal, status change, etc.). `EVENT → READMODEL` is exempt from column ordering **only when the read model already feeds an AUTOMATION** (`READMODEL → AUTOMATION` edge; see `learn-eventmodelers-api` §3 and `eventmodeling-orchestrating-event-modeling`'s "No backward arrows") — a later event connecting back to an earlier-placed todo-list read model is normal for that accumulator shape, so add the connection if it's missing rather than assuming the scenario is impossible. If the read model has no automation to feed, the backward connection is rejected — by Step 5 this should already have been modeled the forward way (see `eventmodeling-identifying-outputs` Step 5g's copy pattern: a new read model + screen copy in the later event's column, never a link back). If it wasn't, write the scenario against that forward-placed copy rather than the original. Only skip this scenario, with a documented gap (TASK comment), when the superseding event genuinely lives in a different chapter.
- [ ] **GWT vs. storyline decided per read model, not applied uniformly** — apply the decision test from "GWT vs. Storyline — Decision Rule" above to each read model individually; some may qualify for a storyline while the rest of the same model are correctly GWT-only. Don't default to one format for every read model just because it worked for the first one.
- [ ] **No redundancy or contradiction between a read model's GWT scenarios and its storyline** — if both exist for the same read model, read the storyline's beats before finalizing the GWTs. A GWT that asserts the same state a beat already shows is redundant (delete it); a GWT written without tracing the same causal sequence the storyline encodes can end up asserting something the storyline's beats actually contradict (e.g. claiming two entities coexist in a view when the storyline correctly shows one superseding the other) — delete or fix it, never leave a contradiction on the board.
- [ ] **Cross-context read models handled honestly** — if a read model's true source events live in a different chapter, `given` can't reference them (same-timeline-only, like connections); write the scenario with an empty `given` and say so explicitly in the scenario title, rather than silently omitting the scenario or fabricating a same-timeline event that isn't the real source

**Format and posting:**
- [ ] State preconditions are explicit in Given (not just "Given an order")
- [ ] Actions are clear in When
- [ ] Outcomes are verifiable in Then (event produced or rejection with reason)
- [ ] All scenarios posted to board spec cells via the `/scenarios` API
- [ ] **Workshop facilitation approach documented**
- [ ] **All stakeholder roles (PO, Dev, QA, Domain Expert) perspectives captured**
- [ ] **Edge cases suggested by participants captured**
- [ ] **Why behind business rules documented (not just the what)**

## Gherkin Best Practices

```
Good:
Given an order in "Draft" state
When the customer confirms the order
Then the status changes to "Confirmed"

Bad:
Given order
When stuff happens
Then it works

Good:
And an OrderConfirmed event is produced with:
    | field | value |
    | orderId | order-123 |

Bad:
And an event is produced

Good:
Then the command is rejected
And the error is "Customer not found"

Bad:
Then there's an error
```

## Key Principles

1. **One Scenario = One Test**: Each scenario is testable
2. **Explicit Preconditions**: State is clear in "Given"
3. **Clear Actions**: "When" describes user/processor action
4. **Verifiable Outcomes**: "Then" checks results
5. **Event-Centric**: Every scenario produces or updates events
6. **Business Language**: Use domain terms, not technical jargon
