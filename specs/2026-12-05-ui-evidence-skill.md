# Producing UI evidence skill

Date: 2026-12-05

## Purpose

Give agents a repeatable way to see what the plugin renders, capture before/after screenshots of a change, and get the user's sign-off on the visual change before code review. Modelled on obelus's `producing-ui-evidence` skill. It builds on fixture mode (`specs/2026-12-05-fixture-mode.md`), so captures are reproducible.

### Success criteria

- An agent in any git worktree can capture named scenarios to PNGs in dark and light, with identical results across runs.
- Two agents capturing at the same time never interleave: one waits for the other.
- A capture session leaves Obsidian and the shared vault as it found them: committed theme, no emulation overrides, and no changes to tracked files in the main checkout.
- Rendering changes go through an acceptance pass in plannotator, and the outcome is recorded in the PR.

## Decisions

| Decision | Choice |
| --- | --- |
| Tooling | A bash script shipped in the skill (`scripts/evidence.sh`) with `run`, `start`/`open`/`js`/`capture`/`finish` and `status` subcommands. Revised from skill-only recipes after a cold test (see below). |
| Scenario | One note per scenario, `test-vault/scenarios/<name>.md`, captured whole as `<name>.png`. Interactive states are produced by documented recipes, not by a runner. |
| Initial scenarios | None. `test-vault/Fixtures.md` is deleted; changes add the scenarios they need. |
| Appearance | Every scenario is captured in both dark and light. |
| Before images | Can be captured from any git ref, by building that ref in a reusable worktree. |
| Base dependencies | `npm ci` in the base worktree. |
| Evidence location | Gitignored `.ui-evidence/<branch>/` in the agent's own worktree. |
| Shared vault | The main checkout's `test-vault/`, which is the only vault registered with Obsidian. |
| Concurrency | An `mkdir` lock held for a whole capture session, broken when older than 30 minutes. |
| Acceptance | `plannotator annotate --gate --json` with obelus's routing, recorded as an `Acceptance:` line in the PR body. |

## Revision: script instead of inline recipes

A cold test by an agent in an isolated git worktree found that Claude Code's worktree guard refuses the inline recipes:
- it treats `obsidian … eval` as shell `eval`
- it refuses `git -C <main checkout>`
- it refuses long compound commands

The agent only succeeded by moving the steps into script files. The capture session therefore ships as `scripts/evidence.sh`. The steps below describe what the script does.

The interactive flow keeps the lock across separate commands. Every command refreshes the lock's mtime so a long session isn't broken as stale. `capture --current [--selector CSS] NAME` captures the open view (or one element) without reopening the note. `js FILE` runs a JavaScript file in Obsidian and exits non-zero when it throws, because the obsidian CLI itself exits 0 on errors.

The same test also found:
- **Dependencies:** a fresh worktree needs `npm ci`; the script runs it when `node_modules` is missing.
- **Build failures** must stop the session.
- **Theme race:** `changeTheme` writes `appearance.json` asynchronously, so restore polls for up to 10 seconds before checking the file out.

A second cold test found:
- **Leftover modals:** a modal left open by an earlier session covered later captures. `start`, `open`, scenario captures and `finish` now close open modals by pressing Escape through CDP (verified to close the create-task modal), and fail if one stays open.
- **Interactive befores:** while a session started with `--base` is open, `capture` defaults to `before/`, so interactive states pair by name with their afters. The lock's owner file records which tree the session was built from.
- **Base dependencies:** `--base` sessions skip `npm ci` in the agent's own worktree.

An end-to-end demo run, through to an approved acceptance pass, found:
- **One base worktree:** a base worktree per agent worktree meant one `npm ci` each. The base worktree now lives once in the main checkout (`<main>/.ui-evidence/base`). That is safe because only the lock holder uses it. This supersedes the per-worktree location under "Before/after evidence".
- **Docs:** befores come from master's merge-base (`--ref` for stacked branches); the worktree-guard guidance applies to the whole skill; acceptance pages are titled after the change, not the branch.

## Verified facts the script relies on

- **Targeting:** the obsidian CLI targets a vault only by name, and `vault=<name>` must come before the command; written after it, it is silently ignored and the active vault is used. Separate per-worktree vaults would all be named `test-vault`, and registering a vault needs the GUI. Hence one shared vault.
- **`eval`:** it awaits a returned promise, but rejects a top-level `return`.
- **Screenshots:** `dev:screenshot` can return a stale frame when the window isn't repainting. `dev:cdp method=Page.captureScreenshot` (optionally with a `clip`) always returns a fresh one; its base64 `data` decodes to the PNG.
- **Emulation:** `Emulation.setDeviceMetricsOverride` and `Emulation.setEmulatedMedia` (`prefers-reduced-motion: reduce`) work through `dev:cdp`. They persist until cleared with `Emulation.clearDeviceMetricsOverride` and an empty `setEmulatedMedia`.
- **Full-height capture:** notes scroll inside Obsidian's own scroller, and blocks render lazily when scrolled into view. Setting the emulated viewport height to the scroller's `scrollHeight` plus the surrounding window chrome renders every block, so one clip of the scroller captures the whole note.
- **Animations:** task fades run through the Web Animations API, so waiting on `document.getAnimations()` to finish settles them.
- **Theme:** `app.changeTheme("moonstone" | "obsidian")` switches light/dark and is persisted, asynchronously, to `test-vault/.obsidian/appearance.json`, which is committed, so it must be switched back.
- **Hidden window:** a covered Obsidian window reports `visibilityState: "hidden"`, and with Electron's background throttling `requestAnimationFrame` never fires, so reading view never renders. `require("@electron/remote").getCurrentWebContents().setBackgroundThrottling(false)` fixes it; restore turns it back on.
- **Reading view:** reading view and the hidden editor view both render the blocks, so selectors must be scoped to `.markdown-reading-view`. Switch modes with `view.setMode(view.modes.preview)`; changing the view state alone leaves reading view empty.
- **Main checkout:** `git worktree list --porcelain` lists the main checkout first, from any worktree.

## Architecture

```
agent worktree                         main checkout (shared)
───────────────                        ──────────────────────
test-vault/scenarios/*.md ──copy──►    test-vault/_evidence/*.md   (gitignored)
plugin/ (dev:fixtures build) ──out──►  test-vault/.obsidian/plugins/todoist-sync-plugin/
.ui-evidence/<branch>/  ◄──PNGs──      Obsidian window "test-vault"
.ui-evidence/base/ (worktree of ref)   .ui-evidence/vault.lock/
```

### The skill

`.claude/skills/producing-ui-evidence/SKILL.md`. It covers:

1. **Writing a scenario:** a note in `test-vault/scenarios/`, named in kebab-case after the state it shows, containing the blocks for that state. It uses filters from the global fixture set, adding to the fixture set when needed, under fixture mode's rule that a task appears only under filters that list it.
2. **A capture session** (below).
3. **Interactive-state recipes:** clicking a task checkbox, opening the create-task modal, hovering. These are driven through `eval`/CDP inside a session and captured with the same capture step, under a scenario-style name.
4. **Before/after evidence and the acceptance pass** (below).

### Capture session

A session captures a list of scenarios from one source tree (the agent's worktree, or the base worktree for befores) into an output directory. In order:

1. **Lock:** `mkdir <main>/.ui-evidence/vault.lock` (atomic). On success, write an owner file with the worktree path, branch and start time. If the lock already exists, read the owner file. Locks older than 30 minutes are treated as abandoned: remove and retry. Otherwise poll until the lock is free. Everything after this step runs with a guaranteed release (step 9), including on failure.
2. **Build:** run `npm run dev:fixtures` from the source tree's `plugin/`, with `VITE_OBSIDIAN_VAULT=<main>/test-vault`.
3. **Sync scenarios:** clear `<main>/test-vault/_evidence/` and copy the *agent's* worktree's `test-vault/scenarios/*.md` into it, even when building from the base worktree, so before and after render the same notes.
4. **Verify and reload:** check `obsidian vault=test-vault eval` reports the vault name `test-vault` and the main checkout's path; abort the session if not. Then reload the plugin. Every CLI call in the session puts `vault=test-vault` first and is wrapped in a timeout.
5. **Fix the environment:** emulate reduced motion and a 1200 px wide viewport at device scale 2. Show the note in reading view and hide the status bar, so neither editor chrome nor the status bar appears in captures.
6. **Capture each scenario, in dark** (`app.changeTheme("obsidian")`):
   1. Open `_evidence/<name>.md`.
   2. Grow the viewport height to the content's full height.
   3. Wait until every `todoist` block has rendered tasks, an empty-state message or an error. Give up after 10 seconds, and treat that as a failure for this scenario.
   4. Wait for all animations to finish, and for one more frame.
   5. CDP-capture a clip of the note content and write `<out>/<name>.png`.
7. **Repeat in light** (`app.changeTheme("moonstone")`), into `<out>-light/`.
8. **Restore:** set the theme back to the committed value, clear both emulation overrides, and restore the status bar.
9. **Unlock:** remove the lock directory.

Captures are 2400 px wide. The height follows the note.

### Before/after evidence

Everything for a branch lives in the agent's worktree under `.ui-evidence/<branch>/`, with `/` in branch names replaced by `-`:

```
.ui-evidence/<branch>/
├── before/<scenario>.png
├── before-light/<scenario>.png
├── after/<scenario>.png
├── after-light/<scenario>.png
└── acceptance.md
```

- **After:** a session from the agent's worktree into `after/`, which also produces `after-light/`.
- **Before:** a session from the base worktree into `before/` and `before-light/`. The base worktree is `.ui-evidence/base/`: a `git worktree` checked out at the merge-base with master (or another chosen ref), reused across sessions and updated to the ref before each use. Run `npm ci` in its `plugin/` whenever its lockfile differs from the last install. It captures scenarios from the *agent's* `test-vault/scenarios/` (step 3 copies from the agent's tree, not the base's), so new scenarios get a before image of the unchanged code.
- **Check the renders:** look at the after images with the Read tool before showing them to the user, and do not present renders that plainly fail the change.

### Acceptance pass

Run it when a change alters what the plugin renders: layout, styling, content, or new or changed states. Otherwise skip it, and record `Acceptance: skipped (<reason>)` in the PR body.

- **`acceptance.md`:** lists the change's UI-relevant acceptance criteria. Then, per scenario, a one-line description and a before | after table for dark, followed by one for light. A scenario whose state could not exist before shows "New state, no before." with the after images alone.
- **Review:** `plannotator annotate --gate --json --title "Acceptance: <branch>" .ui-evidence/<branch>/acceptance.md`, with a 30-minute timeout. Routing on the decision:
  - **`approved`:** record `Acceptance: approved`.
  - **`annotated`:** address each note. Notes on an image name it by its relative path and include a pixel region. Make the change or explain why not, re-capture `after/` if code changed, and reopen. Loop until approved or dismissed.
  - **Anything else, or a plannotator failure:** record `Acceptance: declined (<reason>)`.

## Repository changes

- Delete `test-vault/Fixtures.md`. Add an empty `test-vault/scenarios/` folder with a `.gitkeep`.
- Gitignore `.ui-evidence/` and `test-vault/_evidence/`.
- Add the skill. Mention it in `plugin/CLAUDE.md` next to `dev:fixtures`.

## Error handling

| Failure | Behaviour |
| --- | --- |
| Lock held and fresh | Poll until free. Report the owner while waiting. |
| Lock older than 30 minutes | Break it and continue. Report that it was broken and whose it was. |
| Vault check fails (wrong name/path, Obsidian not running) | Abort before any capture. Release the lock. Tell the user what was found. |
| A scenario doesn't settle within 10 s | No PNG for it. Delete any earlier one. Continue the others, then report each failure with the block state seen. |
| Build fails | Abort the session, release the lock, report the build error. |
| Any failure after the environment is fixed | Still run restore (step 8) and unlock (step 9). |

## Testing seams

There is no code, so no automated tests. The skill is verified by running it once end to end on this branch:
- capture a sample scenario in dark and light from the main checkout and from a second worktree
- capture a before from master through the base worktree
- check that a second session started while one holds the lock waits
- confirm `git status` in the main checkout is clean afterwards, with the theme and emulation restored
- open an acceptance page in plannotator
