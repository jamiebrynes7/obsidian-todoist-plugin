---
# obsidian-todoist-plugin-xhd5
title: Assignment, sharing and workspace terms
status: todo
type: task
priority: normal
created_at: 2026-12-05T23:04:00Z
updated_at: 2026-12-06T12:59:58Z
parent: obsidian-todoist-plugin-v4ai
blocked_by:
    - obsidian-todoist-plugin-ms9o
    - obsidian-todoist-plugin-qdp5
---

**Spec:** `specs/2026-12-05-sync-tasks-local-filters.md` — Filter grammar to support (Assignment, workspace:); Upstream facts (Other resources needed)

## What to build

Filter terms that depend on people and workspaces, resolved against the synced collaborators, workspaces and the current user.

## Acceptance criteria

- [ ] assigned and !assigned evaluate on the task's responsible user.
- [ ] assigned to: me | others | <name>, assigned by: me | <name>, added by: me | <name> evaluate correctly, matching names as they appear in the synced collaborators.
- [ ] shared matches tasks in shared projects.
- [ ] workspace: <name> matches tasks in projects belonging to that workspace.
- [ ] A name that matches no collaborator or workspace evaluates as no match rather than throwing.

## Notes from obsidian-todoist-plugin-ms9o

- Collaborators are a plain `Repository` keyed by user id. `assigned to: <name>` needs a lookup by `fullName`, which `NamedRepository` can't provide, because it matches on `name`.
- Fixture tasks are REST `Task`s, and the fake `/sync` makes up `responsibleUid`, `addedByUid` and `assignedByUid`. To give assignment scenarios fixture data, let fixture tasks declare those fields.
