---
name: producing-ui-evidence
description: Use when you need to see what the plugin renders in Obsidian — "screenshot this block", "show me what the query looks like", "capture before/after", a change to UI components, styles or date/label formatting — or when adding a UI scenario. Captures scenario notes from test-vault to PNG in dark and light through the obsidian CLI with fixture data, and runs the before/after acceptance pass in plannotator.
---

# Producing UI Evidence

A **scenario** is a note in `test-vault/scenarios/<name>.md` holding the `todoist` blocks for one state. A **capture session** builds the plugin in fixture mode into the shared test vault and renders each scenario, in dark and light, to `<name>.png`. Read the PNGs with the Read tool to look at them.

Fixture mode (`npm run dev:fixtures`, see `plugin/CLAUDE.md`) serves the API from `plugin/src/fixtures/starterSet.ts` with a frozen clock. Captures are therefore identical across runs and machines, and never touch a real Todoist account.

## Rules that keep sessions safe

These exist because one Obsidian window is shared by every agent and by the user.

- **Hold the lock for the whole session.** Only the main checkout's `test-vault` is registered with Obsidian, and the CLI can only target vaults by name, so concurrent agents in other worktrees all drive the same window. Take the lock before building and release it only after restoring. A session that skips the lock can capture another agent's build.
- **Put `vault=test-vault` before the command, every time.** After the command it is silently ignored, and the command runs against whatever vault the user has open, which may be their real one. Verify the vault before the first action.
- **Always restore, even on failure.** The session changes the theme (persisted to a committed file), emulates a viewport and reduced motion, and disables background throttling. If you skip the restore, the user's Obsidian stays altered and the main checkout shows a modified `appearance.json`.
- **Capture with CDP, not `dev:screenshot`.** When Obsidian's window is covered, macOS reports it hidden: `dev:screenshot` returns stale frames, and reading view does not render until background throttling is turned off.

The exact commands for every step are in `references/capture-session.md`. Follow them as written: each wait and check exists because skipping it produced wrong captures.

## Writing a scenario

- Name it in kebab-case after the state it shows (`overdue-with-labels`, `grouped-by-section`), unique within `test-vault/scenarios/`.
- Use filters from the fixture set's `filters` map. A task appears only under filters that list it, so adding tasks for a new scenario does not disturb existing ones. If the state needs data the starter set lacks, add tasks and a new filter to `starterSet.ts` rather than reusing an existing filter.
- Keep one state per note. Before/after images pair by note name, so a note that mixes states makes a change hard to see.
- Commit scenarios with the change that needs them. There are none to start with.

Interactive states (a completed task, an open modal, a hover) are not notes. Produce them inside a session with the recipes in `references/interactions.md`, and capture them under a scenario-style name.

## Before/after evidence

Everything for a branch lives in your worktree under `.ui-evidence/<branch>/` (gitignored, with `/` in the branch name replaced by `-`):

```
before/<name>.png   before-light/<name>.png
after/<name>.png    after-light/<name>.png
acceptance.md
```

- **after:** a session from your worktree.
- **before:** a session that builds from the base worktree (`.ui-evidence/base`, checked out at the merge-base with master) but still renders *your* scenario notes, so new scenarios get a before image of the unchanged code. This works at any point, before or after you change code; setup is in `references/capture-session.md`.

Look at the after images yourself before showing them to anyone. Do not hand over a render that plainly fails the change.

## The acceptance pass

Run it when a change alters what the plugin renders: layout, styling, content, or new or changed states. The user accepts the rendered change before code review. Otherwise skip it, and put `Acceptance: skipped (<reason>)` in the PR body.

Write `acceptance.md` and run the plannotator loop as described in `references/acceptance.md`. Record the outcome in the PR body as one of:
- `Acceptance: approved`
- `Acceptance: declined (<reason>)`
- `Acceptance: skipped (<reason>)`
