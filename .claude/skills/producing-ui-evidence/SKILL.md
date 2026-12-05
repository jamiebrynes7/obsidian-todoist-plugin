---
name: producing-ui-evidence
description: Use when you need to see what the plugin renders in Obsidian — "screenshot this block", "show me what the query looks like", "capture before/after", a change to UI components, styles or date/label formatting — or when adding a UI scenario. Captures scenario notes from test-vault to PNG in dark and light through the obsidian CLI with fixture data, and runs the before/after acceptance pass in plannotator.
---

# Producing UI Evidence

A **scenario** is a note in `test-vault/scenarios/<name>.md` holding the `todoist` blocks for one state. `scripts/evidence.sh` (in this skill's directory) builds the plugin in fixture mode into the shared test vault and renders each scenario, in dark and light, to `<name>.png`. Read the PNGs with the Read tool to look at them.

Fixture mode (`npm run dev:fixtures`, see `plugin/CLAUDE.md`) serves the API from `plugin/src/fixtures/starterSet.ts` with a frozen clock. Captures are therefore byte-identical across runs and builds, and never touch a real Todoist account.

## Running it

From anywhere in your worktree, with a Bash timeout of up to 30 minutes, since it may wait for another agent's session:

```bash
bash .claude/skills/producing-ui-evidence/scripts/evidence.sh run                 # after/ + after-light/
bash .claude/skills/producing-ui-evidence/scripts/evidence.sh run --base          # before/ + before-light/
bash .claude/skills/producing-ui-evidence/scripts/evidence.sh run name-a name-b   # only these scenarios
```

Run the script with no arguments for every subcommand and option.

- **Defaults:** output goes to `.ui-evidence/<branch>/` in the worktree you run it from (gitignored), so run it from inside your own worktree. With no names, every scenario is captured. The first run in a fresh worktree also runs `npm ci` there.
- **Before images:** `--base` builds your branch's merge-base with master, not your last commit. If your branch is stacked on another feature branch, pass `--ref <that branch>`. The build comes from one worktree shared by all agents, `.ui-evidence/base` in the main checkout, but it still renders *your* scenario notes. New scenarios therefore get a before image of the unchanged code, and befores can be captured at any time, before or after you change code.
- **One command per step.** Claude Code's worktree guard refuses long compound commands, `cd` or `git -C` into the main checkout, and inline `obsidian … eval`, but allows short `bash <script>` calls. Run each script call as its own command, and write files with the Write tool rather than heredocs.
- **Failures:** a scenario that doesn't settle within 10 seconds gets no PNG and is reported. The run exits non-zero, but the other scenarios are still captured.
- **Leftover build:** the shared vault keeps the last session's build loaded. That's expected; the next session rebuilds.

Why it is a script, and why not to improvise around it:
- **One window for everyone.** Only the main checkout's `test-vault` is registered with Obsidian, and the CLI can only target vaults by name, so every agent in every worktree drives the same window. The script holds a lock for the whole session. If it reports that it is waiting for another worktree, let it wait. A lock older than 30 minutes is broken as abandoned.
- **Always restored.** It changes the theme (persisted to a committed file), emulates a fixed viewport and reduced motion, and disables background throttling, then restores all of it on exit, including on failure.
- **The waits matter.** Obsidian's window counts as hidden whenever it is covered: `dev:screenshot` returns stale frames, and reading view renders nothing until throttling is off. Blocks render lazily and fade in. The script's waits exist because skipping each one produced wrong captures.

If you must talk to Obsidian directly, always put `vault=test-vault` *before* the command. After the command it is silently ignored, and the command hits whatever vault the user has open.

## Writing a scenario

- Name it in kebab-case after the state it shows (`overdue-with-labels`, `grouped-by-section`).
- Each block is a `todoist` code block of YAML options; the full set is in `docs/docs/query-blocks.md`:

  ````markdown
  ```todoist
  name: "Today and overdue"
  filter: "today | overdue"
  ```
  ````
- Use filters from the fixture set's `filters` map. A task appears only under filters that list it, so adding tasks for one scenario doesn't disturb others. If the state needs data the starter set lacks, add tasks and a new filter to `starterSet.ts` rather than editing an existing filter.
- Keep one state per note. Before/after images pair by note name.
- Don't set a block to hide when empty: an empty, hidden block never settles.
- Commit scenarios with the change that needs them.

Interactive states (a completed task, an open modal, a hover) are not notes. Drive them inside an open session, for both before and after, as described in `references/interactions.md`.

## Before/after evidence

```
.ui-evidence/<branch>/
├── before/<name>.png   before-light/<name>.png
├── after/<name>.png    after-light/<name>.png
└── acceptance.md
```

Look at the after images yourself before showing them to anyone. Do not hand over a render that plainly fails the change.

## The acceptance pass

Run it when a change alters what the plugin renders: layout, styling, content, or new or changed states. The user accepts the rendered change before code review. Write `acceptance.md` and run the plannotator loop as described in `references/acceptance.md`. Record the outcome in the PR body as one of:
- `Acceptance: approved`
- `Acceptance: declined (<reason>)`
- `Acceptance: skipped (<reason>)`, for example `skipped (no rendering change)`
