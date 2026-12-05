# Interactive states

An interactive state is driven by JavaScript run inside Obsidian while a session holds the lock. Write each snippet to a file under `.ui-evidence/` (gitignored) with the Write tool, and run it with `evidence.sh js FILE`.

- **Return a value:** make a snippet an async IIFE that returns a short status string. `js` waits for the returned promise.
- **Throw on failure:** `js` exits non-zero when the snippet throws, so check its exit status before capturing.
- **One command per step.** Run each step below as its own Bash command. Claude Code's worktree guard refuses long compound commands and inline `obsidian … eval`, but allows short `bash <script>` calls.

```bash
S=.claude/skills/producing-ui-evidence/scripts/evidence.sh
bash $S start                       # lock, build, sync, fix the environment
bash $S open <scenario>             # the scenario note the interaction starts from
bash $S js .ui-evidence/complete-task.js
bash $S capture --current <scenario>-after-completing-task
bash $S finish                      # always: restore and unlock
```

`capture --current NAME` captures the open view as it is, without reopening the note, in both themes. Add `--selector CSS` to capture one element instead of the note, such as a modal. Run `finish` even when a step fails, or the lock stays held until it goes stale.

Notes:
- **Reading view.** Captures use reading view. The hidden editor view renders the blocks too, so prefix selectors with `.markdown-reading-view` or you will match elements twice.
- **Writes persist until reload.** Fixture mode applies writes in memory until the plugin reloads, so a completed task stays gone until the next `start`.
- **Modals.** `open`, `capture` of a scenario, `start` and `finish` all close any open modal first, and fail if one won't close. Within `--current` steps, close one yourself with `bash $S close-modals`.

## Before images of an interactive state

Repeat the same steps in a session started with `start --base`. While a base session is open, `capture` writes to `before/` and `before-light/` instead of `after/`, so the same capture name pairs the two:

```bash
bash $S start --base
bash $S open <scenario>
bash $S js .ui-evidence/complete-task.js
bash $S capture --current <scenario>-after-completing-task   # → before/ and before-light/
bash $S finish
```

If the interaction itself is new (it fails on the base code), the state has no before; say so on the acceptance page.

## Complete a task

Each task row is a `.todoist-task-container` holding the `.todoist-task-checkbox` and the `.todoist-task`.

```js
(async () => {
  const content = "Team standup";
  const row = [...document.querySelectorAll(".markdown-reading-view .todoist-task-container")]
    .find((r) => r.querySelector(".todoist-task-content")?.innerText === content);
  if (!row) throw new Error("no task: " + content);
  row.querySelector(".todoist-task-checkbox").click();
  const start = Date.now();
  while (document.contains(row) && Date.now() - start < 5000) await new Promise((r) => setTimeout(r, 100));
  if (document.contains(row)) throw new Error("task still present: " + content);
  return "completed " + content;
})()
```

## Open the create-task modal

```js
(async () => {
  app.commands.executeCommandById("todoist-sync-plugin:add-task");
  const start = Date.now();
  while (!document.querySelector(".modal-container .modal") && Date.now() - start < 5000) await new Promise((r) => setTimeout(r, 100));
  if (!document.querySelector(".modal-container .modal")) throw new Error("create-task modal did not open");
  return "modal open";
})()
```

Capture it with `capture --current --selector ".modal-container .modal" create-task-modal`, then close it with `bash $S close-modals`.

To see the other commands, run `app.commands.listCommands().filter((c) => c.id.startsWith("todoist-sync-plugin:")).map((c) => c.id)` in a `js` file.

Date pickers inside the modal use React Aria's calendar, which highlights the real current date and follows the system locale. Calendar captures are therefore not reproducible across days or machines; say so if you include one.

## Hover

Hover states and tooltips respond to real pointer events. Dispatch one through CDP at the element's centre: first measure the element in a `js` snippet that returns its centre, then run `obsidian vault=test-vault dev:cdp method=Input.dispatchMouseEvent params='{"type":"mouseMoved","x":X,"y":Y}'`. Capture with `--current`. Switching theme between the dark and light captures can drop a hover, so check both images.
