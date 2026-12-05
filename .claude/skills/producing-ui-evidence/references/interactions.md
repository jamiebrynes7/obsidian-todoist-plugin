# Interactive states

Run these inside a capture session (lock held, environment fixed), after opening the scenario note that the interaction starts from. Each recipe ends in a state you then capture with the step 4 loop body from `capture-session.md`, under a scenario-style name (e.g. `today-after-completing-standup`).

Fixture mode applies writes in memory until the plugin reloads. Completing a task really does remove it, and step 3's reload of the next session restores it.

## Complete a task

Find the task by its content and click its checkbox. Then wait for it to leave the DOM.

```bash
o eval code='(async () => { const content = "Team standup"; const task = [...document.querySelectorAll(".workspace-leaf.mod-active .todoist-task")].find((t) => t.innerText.includes(content)); if (!task) return "no task: " + content; task.querySelector(".todoist-task-checkbox").click(); const start = Date.now(); while (document.contains(task) && Date.now() - start < 5000) await new Promise((r) => setTimeout(r, 100)); return document.contains(task) ? "still present" : "completed"; })()'
```

## Hover

Obsidian tooltips and hover states respond to real pointer events, so drive the hover through CDP at the element's centre:

```bash
P=$(o eval code='(() => { const r = document.querySelector("<selector>").getBoundingClientRect(); return JSON.stringify({ x: r.x + r.width / 2, y: r.y + r.height / 2 }); })()' | sed 's/^=> //')
o dev:cdp method=Input.dispatchMouseEvent params="{\"type\":\"mouseMoved\",\"x\":$(echo "$P" | jq .x),\"y\":$(echo "$P" | jq .y)}"
```

## Open the create-task modal

```bash
o command id=todoist-sync-plugin:add-task
o eval code='new Promise((resolve) => { const start = Date.now(); const check = () => document.querySelector(".modal-container .modal") ? resolve("open") : Date.now() - start > 5000 ? resolve("modal did not open") : setTimeout(check, 100); check(); })'
```

A modal is not part of the note, so capture it with a clip of `.modal-container .modal` rather than the step 4 note clip. Close it afterwards with `o eval code='(document.querySelector(".modal-container .modal-close-button")?.click(), "closed")'`.

List other command ids with `o commands filter=todoist-sync-plugin`.

Date pickers inside the modal use React Aria's calendar, which highlights the real current date and follows the system locale. Calendar captures are not reproducible across days and machines; say so if you include one.
