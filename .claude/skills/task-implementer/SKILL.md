---
name: task-implementer
description: Use when asked to implement a bean, work on a bean, or pick up a task by its bean id (e.g. "implement obsidian-todoist-plugin-abcd", "work on this bean"). Drives the full loop — read, validate, branch, implement, user acceptance of UI changes, subagent review, user code review, then land via a PR with auto-merge.
---

# Task Implementer

Implement a bean end-to-end: read it, confirm it is actually ready, build it, get it reviewed, and land it. The discipline that matters most here is **not skipping validation** — implementing a half-specified or blocked bean wastes work and produces the wrong thing. Surface problems to the user before writing code, not after.

Track progress through the steps below by keeping the bean's own checklist items current as you go (`- [ ]` → `- [x]`).

## Step 1 — Read the bean

```bash
beans show --json <id>
```

Also pull the surrounding context, because a task rarely makes sense alone:

```bash
beans query --json '{ bean(id: "<id>") { title body status type priority parent { id title body status } children { id title status } blockedBy { id title status } } }'
```

Read the parent for intent, and the spec the bean points at (`**Spec:**` line, under `specs/`) for the decisions behind it. Note any children — a bean with children is usually a container and should not be implemented directly.

## Step 2 — Validate, and stop if anything is off

Check the bean against this list before touching code:

- **Scope is clear** — you can state what "done" looks like and what areas it touches.
- **Not blocked** — every `blockedBy` bean is `completed`, and no ancestor is blocked. The CLI's own `ready` logic respects this; an unfinished blocker means stop.
- **Status fits** — it is `todo` or `in-progress`, not `draft` (needs refinement), `completed`, or `scrapped`.
- **Internally consistent** — acceptance criteria, description, parent intent and the spec do not contradict each other.
- **No stale assumptions** — references to code, modules, or APIs in the bean still match reality. Verify the ones the work depends on. Where the spec and the code disagree, the code wins; raise the gap.

If everything checks out, set the bean in-progress (`beans update <id> -s in-progress`) and continue.

**If anything is ambiguous, contradictory, blocked, or out of date — STOP.** Present the specific discrepancies to the user as a short list and ask how to resolve them. Do not guess and proceed, and do not silently "fix" the bean's intent. Resolving a discrepancy may mean editing the bean body, splitting it, or unblocking a dependency — let the user decide. Resume implementation only once the bean is coherent and unblocked.

## Step 3 — Branch

Implement on a dedicated branch cut from an up-to-date `master`, never directly on `master`. The branch tracks a **unit of work**, which is not always one bean:

- A task — standalone or under an epic — gets its own branch named `<type>/<slug>` (e.g. `task/sync-the-full-account-resource-set`), using the bean's `type` and `slug` fields from `beans show`. Each lands as its own PR.
- When the bean is one of several sibling tasks under a parent **feature** meant to ship together, share the parent's branch rather than cutting a per-task branch — name it `<parent-type>/<parent-slug>` from the parent bean's fields. If that branch already exists, check it out and build on it; otherwise create it.

```bash
git fetch origin && git checkout -b <type>/<slug> origin/master   # or `git checkout <existing-branch>` to join shared work
```

If you are already on the right non-`master` branch for this unit of work, stay on it.

## Step 4 — Implement

**Load the `coding-effectively` skill before writing any code** — invoke it via the Skill tool, do not merely recall it. This holds even when the bean seems to spell out the work: a well-specified bean reads like transcription, which is precisely when the standards get skipped, and the judgment calls it does not cover (a missing bound, a test that cannot fail, a name that fights the surrounding code) are the ones that reach review.

**If the bean will change what the plugin renders** — layout, styling, content, date/label formatting, or a new or changed state — pick or write the UI scenarios in `test-vault/` that show the change now, while the intent is fresh, as the **producing-ui-evidence** skill describes. Its `--base` mode builds the before images from your branch's merge-base, so they can be captured at any point.

Then build what the bean describes, following the repo's conventions (root `CLAUDE.md` and the nearest workspace `CLAUDE.md`, e.g. `plugin/CLAUDE.md`). In particular:

- All user-facing text in the plugin goes through i18n.
- No default exports.
- Comments follow the **house-style-code-comments** skill: keep only the ones that explain *why*.
- User-visible changes get an entry in the `## Unreleased` section of `docs/docs/changelog.md`, written with the **write-changelog** skill. Purely internal changes get none.
- If the change makes a `CLAUDE.md` statement stale (structure, commands, design decisions), update it in the same change.

Check off each acceptance criterion on the bean as you satisfy it, so the bean reflects real progress:

```bash
beans update <id> --body-replace-old "- [ ] <item>" --body-replace-new "- [x] <item>"
```

Validate the way CI (`.github/workflows/premerge.yml`) does, in each workspace you touched:

| Workspace | Commands (run from the workspace directory) |
| --- | --- |
| `plugin/` | `npm run lint:check`, `npm run check`, `npx vitest run`, `npm run build` |
| `docs/` | `npm run build` |
| `scripts/` | `npm run check`, `npm run lint:check`, and `npm run gen` must leave no diff |

Use `npx vitest run` rather than `npm run test`: the latter starts Vitest in watch mode when attached to a terminal.

Do not move on with failing checks.

## Step 5 — User acceptance (when rendering changes)

Run this step only when the change alters what the plugin renders: layout, styling, content, or new or changed states. Otherwise skip it, and record the skip and its reason in the PR body's `Acceptance:` line (e.g. `skipped (no rendering change)`).

The user accepts the rendered change before anyone reviews the code. Follow the **producing-ui-evidence** skill's "Before/after evidence" and "The acceptance pass" sections:

1. Capture `before/` with `--base` and `after/` from your branch for the scenarios picked in Step 4, plus any written for new states. Look at the after images yourself first; do not hand over a render that plainly fails the change.
2. Write the acceptance page from the bean's UI-relevant acceptance criteria.
3. Run the plannotator loop and route on its decision:
   - **approved** — continue to Step 6; the PR body records `Acceptance: approved`.
   - **annotated** — address every note, re-capture `after/`, and reopen the page, as the skill describes. Repeat until approved or dismissed.
   - **dismissed** (any other decision) — continue to Step 6; the PR body records `Acceptance: declined (<reason>)`.

## Step 6 — Subagent review

Hand the change to fresh subagents rather than reviewing your own work — a second context catches what the implementing one rationalizes away. Two read-only passes, dispatched **in this order**:

1. **`design-reviewer`** (`subagent_type: design-reviewer`) — wraps the **design-reviewer** skill: types that don't mean one thing, logic in the wrong layer, paired operations kept apart, contracts that can't grow. Give it the diff scope for this bean and the bean's purpose. You are the worst-placed reader for this pass: you just chose these shapes, so you are the least likely to notice that a type is stretched or a check sits in front of the module that owns it.
2. **`code-reviewer`** (`subagent_type: code-reviewer`) — wraps the critical-code-reviewer discipline. Scope it to the diff for this bean and give it the bean's acceptance criteria so it checks intent, not just style.

Design first: its findings tend to move logic and reshape types, which the code review should see.

Triage the design findings by the ownership and severity the skill assigns them:

- **Introduced / Required** — fix before moving on. These are cheap now and expensive once merged.
- **Introduced / Suggestion** — apply the worthwhile ones; offer the rest as follow-up beans.
- **Entrenched** — put them to the user at Step 7 rather than deciding alone; whether to widen the bean's scope is the user's call.
- **Pre-existing / Follow-up** — offer as follow-up beans and never block on them.
- **question** — answer it from what you know, or bring it to the user at Step 7.

An empty result is a normal outcome.

Triage the code reviewer's findings: address Blocking and Required items before landing. For Suggestions, apply the worthwhile ones and offer the rest to the user as optional follow-up beans.

Re-run the validation from Step 4 after any fixes from either pass.

## Step 7 — User code review

Before committing, request a review from the user — the subagents check the code, but only the user can confirm it matches what they actually wanted. Use the **plannotator-user-code-review** skill to collect structured annotations, then address each item. Bring along any Entrenched design findings and open questions from Step 6. Re-run the validation after any changes.

Treat this as a gate: do not commit until the user's review is resolved.

## Step 8 — Mark done, roll up finished ancestors, and commit

Only when every acceptance criterion on the bean is checked and both reviews are resolved:

1. Add a `## Summary of Changes` section describing what was done, and set the bean completed:

   ```bash
   beans update <id> -s completed --body-append "## Summary of Changes

   <what changed and why>"
   ```

2. **Roll up finished ancestors.** A feature/epic is a container whose job is done once its children are, so finishing this bean may finish its parent. Walk up the parent chain: whenever every child of an ancestor is now terminal (`completed`/`scrapped`), complete that ancestor too — with its own one-line `## Summary of Changes` — and keep going up until you hit an ancestor that still has unfinished children, then stop. Doing this now lands the parent's status change **in this PR**; deferring it strands a bean edit that then has to reach `master` on its own.

   ```bash
   beans query --json '{ bean(id: "<parent-id>") { children { status } } }'   # all terminal?
   beans update <parent-id> -s completed --body-append "## Summary of Changes

   <one line: every child landed; what the feature/epic delivered>"
   ```

   Judgment at the top of the chain: if an ancestor (usually an epic) carries a precondition or criteria beyond "children done", or its children were mostly `scrapped`, leave it and flag it for the user rather than auto-completing.

3. **File deferred follow-up beans now, before committing.** Anything you consciously punted — a review Suggestion you chose not to apply, a hardening gap, an edge case out of scope — gets its bean created here, so the bean file lands in *this* PR alongside the change that spawned it. Reference the spawning bean id in the new bean's body; the PR's `Follow-ups:` line (Step 9) supplies the reverse link.

4. Commit **the code changes plus every bean file you touched — this bean, any rolled-up ancestors, and any follow-up beans filed above — together** in one commit on the branch. Bean state and the code it describes must never drift apart. Use the **write-git-commit** skill for the message format, and add a `Bean: <id>` trailer to the body. Reference GitHub issues with `Addresses #123`, never `Fixes`/`Closes`/`Resolves`.

## Step 9 — Open a PR and land it

Invoking this skill on a bean is the request to land it; the user acceptance in Step 5 and the user code review in Step 7 are the human gates, so you do not need to ask again before opening the PR.

1. Push the branch and open a PR into `master`. Write a real title and body rather than relying on `--fill`:

   ```bash
   git push -u origin <branch>
   gh pr create --base master --title "<scope>: <summary>" --body "$(cat <<'PRBODY'
   <what changed and why>

   Completes: <this bean id, plus any ancestors rolled up in Step 8>
   Follow-ups: <ids of any deferred follow-up beans, or "none">
   Acceptance: <approved | declined (<reason>) | skipped (<reason>)>
   PRBODY
   )"
   ```

   End the body with the attribution line the session's instructions ask for, if any.

2. Enable auto-merge (rebase), so the PR rebases onto `master` once the required checks (`plugin`, `docs`, `scripts`) pass rather than holding open. The repo deletes merged branches itself.

   ```bash
   gh pr merge --auto --rebase
   ```

   If this errors because the required checks aren't registered yet, wait a few seconds and retry — auto-merge only sticks once GitHub has queued the checks.

3. Wait for the merge to actually happen, then confirm it:

   ```bash
   gh pr checks --watch        # blocks until CI resolves; non-zero exit means a check FAILED
   gh pr view --json state,mergedAt --jq '{state, mergedAt}'
   ```

   A non-zero exit from `--watch` is not a reason to abort — it means a check failed. Identify the failure and return to **Step 4 (Implement)** to fix it; if the fix is non-trivial, run the review loop (Steps 5–7, Step 5 only if the fix changes rendering) again before pushing. Prefer amending the existing commit(s) for a CI fix over stacking new "fix CI" commits — the rebase merge replays every commit onto `master`, so keep the history clean (amending a pushed commit needs `git push --force-with-lease`). Then let auto-merge retry. If `--watch` succeeds but `state` is still `OPEN` (auto-merge can lag the checks), wait and re-check until `mergedAt` is set. Never force the merge past a red check.

4. Once merged, return to `master` and sync. A rebase-merged branch is replayed with new commit SHAs, so git's safe `-d` would refuse it as "not merged" — use `-D`:

   ```bash
   git checkout master && git pull --rebase
   git branch -D <branch>
   ```

The `Follow-ups:` line lists the beans you filed in Step 8 for deferred work — filed *before* the commit so their files ride in this PR, keeping a change and the follow-ups it spawns as one logical group. If a follow-up only becomes apparent after landing, file it then and link it in a PR comment.
