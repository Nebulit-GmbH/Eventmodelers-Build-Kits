---
name: review-learnings
description: Go through the list of recorded learnings and clean it up - merge duplicates and near-duplicates into one terse line, retract learnings that are wrong or obsolete. Use when asked to review, clean up, dedupe or curate the learnings, or when AGENTS.md has grown noisy.
---

# Review Learnings

`.build-kit/AGENTS.md` is generated from the learnings recorded in this kit. This skill reviews that list, tidies it **only through the curator commands**, and applies the result to `AGENTS.md` at the end - never edit `AGENTS.md` by hand.

## Steps

1. Bring the list up to date, so you review what the platform holds too (needs board credentials; skip if the kit does not use the platform):

   ```bash
   npx @eventmodelers/cli apply-learnings
   ```

2. List every learning with its id:

   ```bash
   npx @eventmodelers/cli learnings --ids
   ```

   Ids are shown as the first eight characters, which is enough for the commands below.

3. Go through the whole list once and group the learnings:
   - **Duplicates / near-duplicates** - the same point worded differently, or one learning contained in another.
   - **Wrong or obsolete** - contradicted by the code, the git log or the slice definitions, or about something that no longer exists.
   - **Fine** - everything else. Leave it alone.

4. Merge each duplicate group into one terse line:

   ```bash
   npx @eventmodelers/cli learn --merge <id,id,...> "<combined text>" --reason "<why they are the same>"
   ```

   Add `--topic` to set the heading (with sharing on it is sent to the platform as the merged learning's topic), and `--scope` when the sources have different scopes (`system` = true of the modeled domain, `repo` = about the codebase and its tooling).

   **Revert the sources on the platform.** With sharing on, a merge records the combined learning on the platform as a *new* learning and does not remove the sources there, so every platform copy would show up next to the merged one. Revert each source yourself, with its full platform id:

   - Before merging, read the full ids: `GET {baseUrl}/api/org/{organizationId}/boards/{boardId}/learnings` (each learning carries its optional `topic` there too; the CLI only shows the first eight characters, and after the merge it no longer knows the sources, so `learn --retract` fails with "no learning with id").
   - After the merge, for each source id (not the merged one): `POST {baseUrl}/api/org/{organizationId}/boards/{boardId}/learnings/{id}/revert` (201 = reverted; 409 `LEARNING_ALREADY_REVERTED` = nothing to do). Credentials come from `.eventmodelers/config.json`; never print the token.
   - Run `apply-learnings` and check the platform count dropped by the number of sources that were reverted.

5. Retract a wrong or obsolete learning, with the evidence you checked:

   ```bash
   npx @eventmodelers/cli learn --retract <id> --reason "<what you found>"
   ```

6. Apply the cleaned list to `AGENTS.md`. A retraction removes a line by its text, so a line that was reworded or summarized in the file would stay; regenerating from the list makes the file match it exactly:

   ```bash
   npx @eventmodelers/cli learnings --rebuild
   ```

   Then print `npx @eventmodelers/cli learnings` and check the file shows what you kept.

7. Finish with one line: how many learnings you merged and how many you retracted, and the count before and after.

## Rules

- **No new learnings.** Merge or retract only.
- **A merge must not lose information:** the combined text says everything its sources said, in one line, and adds nothing.
- **Retract only with evidence** you have checked (code, git log, slice definitions) and put it in `--reason`. If you cannot judge a learning, keep it.
- `system` learnings are about the modeled domain: merge or retract them only when the evidence is in the slices or the code.
- Do not reword a learning that is fine on its own, and do not reorder or regroup for style.

## Notes

- With sharing on (`config --learnings on`), a retraction or merge of a learning this kit shared is also sent to the platform. Pass `--no-share` to keep a change local.
- A merge does not remove its sources on the platform: revert them as described in step 4. Learnings that came from the platform are not reverted there by a local retract, and the next `apply-learnings` may bring one back if the platform still holds it. To drop such a learning for good, remove it on the platform (`/learnings` in the app).
