# Acceptance pass

## The page

Write `.ui-evidence/<branch>/acceptance.md`. It lists the change's UI-relevant acceptance criteria first, then one section per scenario. Each section has a one-line description and before | after tables for dark and light. Images are referenced by path relative to the page. Title it after the change, not the branch: agent worktree branches have names like `worktree-agent-…`.

```markdown
# Acceptance: <one-line summary of the change>

## Criteria

- <each UI-relevant acceptance criterion>

## overdue-with-labels

Overdue tasks with several labels, showing the new label truncation.

| Before (dark) | After (dark) |
| --- | --- |
| ![before](before/overdue-with-labels.png) | ![after](after/overdue-with-labels.png) |

| Before (light) | After (light) |
| --- | --- |
| ![before](before-light/overdue-with-labels.png) | ![after](after-light/overdue-with-labels.png) |

## <new-state>

<what it shows>

New state, no before.

![after](after/<new-state>.png)
![after](after-light/<new-state>.png)
```

Every scenario should have a before image, since befores can be captured at any time from the base worktree. Interactive states get theirs from a `start --base` session (see `interactions.md`). "New state, no before." is only for a state the base code cannot show at all, such as a block option that doesn't exist yet: it renders as a query error there, which is worth showing only if the error itself is relevant.

## The plannotator loop

```bash
plannotator annotate --gate --json --title "Acceptance: <one-line summary>" .ui-evidence/<branch>/acceptance.md
```

It blocks until the user decides, so run it with a 30-minute Bash timeout (1800000 ms), or in the background if you are notified when background commands exit. It serves the page from a local HTTP server. If the sandbox refuses the localhost socket, re-run it with permission to bind one. If it still exits non-zero or prints no decision, treat the pass as declined, giving the failure as the reason.

On success, the last line it prints is a JSON object. Route on its `decision`:

- **`approved`:** record `Acceptance: approved` in the PR body.
- **`annotated`:** the notes are in `feedback`.
  - A note on an image names it by its path relative to the page (e.g. `before-light/overdue-with-labels.png`), with a pixel region `x y w h` of the 2x image. Read that region of the image to see what the note refers to.
  - For each note: summarise it, decide whether it calls for a change, then either make the change or explain why not.
  - If code changed, recapture `after/` and `after-light/` in a new session and reopen the page. Otherwise reopen it as it is.
  - Repeat until the user approves or dismisses.
- **Any other decision** (the page was closed without approving): record `Acceptance: declined (<reason if given>)`.
