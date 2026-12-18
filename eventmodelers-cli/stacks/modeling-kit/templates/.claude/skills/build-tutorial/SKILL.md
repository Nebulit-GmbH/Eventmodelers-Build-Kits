---
name: build-tutorial
description: Build Tutorial. Interview the person about what a tutorial should teach, then write it as an interactive tutorial for this board — steps with a highlighted spot on the screen, an optional check that turns the step green when the board shows it is done, and "do it for me" buttons. Sent as one `tutorial` snippet the person starts on the card or pins to the board. Also answers questions about a tutorial that was sent. Read-only — changes nothing on the board.
---

# Build Tutorial — teach it by doing it

> **Before doing anything else**, invoke the `connect` skill — if not already connected — to resolve `TOKEN`, `BOARD_ID`, `ORG_ID`, and `BASE_URL`. Do not proceed until it has completed.

Prefer `mcp__eventmodelers__*` tools. See `learn-eventmodelers-api` §16 *Chat snippets* for the `tutorial` shape and [tutorial-format.md](tutorial-format.md) for the document it carries (steps, highlights, checks, actions).

The result is **one `tutorial` snippet** holding the **whole** tutorial. The card has a **Start tutorial** button that makes it the person's active tutorial and opens the step card on their board; the thumbtack pins it to the board as a tutorial node. Never send the steps as text, or one step per message.

**This skill never changes the board.**

---

## Step 1 — Ask before writing

A tutorial that guesses its audience is useless. Ask first, and **end the turn** until the person answers. Keep it to the questions that change the tutorial, at most three rounds, each as a `poll` (options with a full `message`) or one short text question:

1. **What should they be able to do afterwards?** One outcome, in their words ("add a slice", "read a chapter", "run the build agent"). Offer the chapters / features you saw on the board as options.
2. **Who is it for, and what do they know?** (new to Event Modeling · knows the notation, new to this board · a developer who will build slices). It decides how much each step explains.
3. **Hands-on or a tour?** Hands-on: steps that the board checks off (`check`) and buttons that do the click for them. Tour: look-and-read steps, **Next** always free.
4. **Language and length** — only if not obvious from the conversation. Default: the board's language, 8–15 steps.

If the person already said it all in the request, skip to Step 2 and say which assumptions you took in one line.

## Step 2 — Read what you will point at

Orient cheaply (`get_board_outline`, `list_slices`), then read the chapter(s) the tutorial is about (`get_slice_data` with `projection: "fields"` and `"specs"`). Use the **real names** of chapters, slices, commands, events and fields in the steps ("Click **Place Order**"), never placeholders — unless the tutorial builds something from scratch on a fresh board, then use the names it asks the person to create.

## Step 3 — Write the steps

Follow [tutorial-format.md](tutorial-format.md). Rules that make a tutorial good:

- **One thing per step**, an imperative title ("Add the Place Order command"), a body of 2–5 short sentences in Markdown, the thing to click in **bold**.
- **Highlight what you mean.** Give every step that points at the screen a `target` (list of selectors, best first); the format lists the selectors the app really has. A step without a target shows the card alone — fine for intros and wrap-ups only.
- **Check what can be measured.** A hands-on step that adds something gets a `check` (`count` of that element type, `titled`, `withFields`, …) so it turns green by itself. Never invent a check kind or an element type that is not in the format.
- **Offer to do it for them** (`actions`) wherever there is a button to click, but never as the only way: the body says how to do it by hand.
- **Explain once.** The first time something comes up, explain it fully; later steps say only what is new.
- **Open and close well.** First step: what they will have built and how long it takes. Last step: what they have now and one next thing to try.
- Do not invent UI. If you are not sure a selector exists, leave `target` out rather than guess.

## Step 4 — Check it, then send it

Before sending, go through this list against the document:

- `$schema` is exactly `eventmodelers-tutorial/1`; `id` is a short slug; `harnesses` is present (copy it from the format); every step has `id` (unique), `section`, `title`, `body`.
- Every `check.kind`, `action.do` and `when` key is one the format lists; `check.count` only grows within one element type (it is "so many on the board by now", not "so many more").
- Every `docs` link points at a page that exists, or is left out.
- The whole thing stays under about 500 KB; no images unless the person gave you ones to include (inline them as `data:` URLs).

Send **one** `tutorial` snippet through `post_chat_message` (`replyTo` = the message you answer) with a one-sentence text: what it teaches and for whom. No step list in the text.

## Step 5 — When the person asks about a tutorial

When the person asks about a tutorial in the chat ("what does step 4 check?", "make it shorter", "add a step about comments"), read it from the snippet message (or the tutorial node's `meta.tutorialJson` via `get_node`), answer from that, and when something must change **send a new snippet** with the whole changed tutorial and the same `id` — a snippet cannot be edited in place.
