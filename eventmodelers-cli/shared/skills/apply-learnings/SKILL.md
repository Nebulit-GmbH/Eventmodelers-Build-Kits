---
name: apply-learnings
description: Load the board's learnings from the platform and apply them to the local AGENTS.md as if they were local learnings. Use when the run loop reports newer platform learnings (with `config --learnings on`), or when asked to pull/sync/apply the team's learnings.
---

# Apply Learnings

The platform keeps the learnings of a board (see `/learnings` in the app). This skill brings them into this kit's `AGENTS.md` through the **same local mechanism** a `learn` call uses — nothing about local learnings changes, and nothing is posted back.

## Steps

1. Run, from the project:

   ```bash
   npx @eventmodelers/cli apply-learnings
   ```

   It loads the learnings (`GET /api/org/{orgId}/boards/{boardId}/learnings`), records every one this kit does not already have as a local learning (duplicates are skipped, so running it twice is harmless), regenerates the learnings in `.build-kit/AGENTS.md`, and remembers the platform version it applied (`.build-kit/.eventmodelers/platform-learnings.json`).

2. Report the result line (`N learnings on the platform … M new`) to the user. Do not edit `AGENTS.md` by hand — it is generated from the recorded learnings.

## Notes

- A platform learning's **topic** (the bubble in the app) becomes its heading in `AGENTS.md`; one without a topic goes under `General`. When the topic of a learning this kit already has changed on the platform, the learning is re-recorded under the new topic. A learning the platform holds *without* a topic keeps the topic it has locally — removing a topic in the app does not remove it here.

- With sharing on (`config --learnings on`), `run` checks the platform's learnings version once at start (`GET …/learnings/version`). If it is higher than the applied one, the loop asks (at a terminal) whether to apply them; yes does exactly this. With no terminal it prints the hint to run this skill and carries on.
- With sharing off, learnings are never shared with the platform. This skill is the only way they come in, and it is always run on request.
- Needs board credentials (`token`, `organizationId`, `boardId`); without them the command fails and says so.
