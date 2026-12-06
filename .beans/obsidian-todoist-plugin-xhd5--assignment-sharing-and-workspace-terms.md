---
# obsidian-todoist-plugin-xhd5
title: Assignment, sharing and workspace terms
status: completed
type: task
priority: normal
created_at: 2026-12-05T23:04:00Z
updated_at: 2026-12-06T17:50:59Z
parent: obsidian-todoist-plugin-v4ai
blocked_by:
    - obsidian-todoist-plugin-ms9o
    - obsidian-todoist-plugin-qdp5
---

**Spec:** `specs/2026-12-05-sync-tasks-local-filters.md` — Filter grammar to support (Assignment, workspace:); Upstream facts (Other resources needed)

## What to build

Filter terms that depend on people and workspaces, resolved against the synced collaborators, workspaces and the current user.

## Acceptance criteria

- [x] assigned and !assigned evaluate on the task's responsible user.
- [x] assigned to: me | others | <name>, assigned by: me | <name>, added by: me | <name> evaluate correctly, matching names as they appear in the synced collaborators.
- [x] shared matches tasks in shared projects.
- [x] workspace: <name> matches tasks in projects belonging to that workspace.
- [x] A name that matches no collaborator or workspace evaluates as no match rather than throwing.

## Notes from obsidian-todoist-plugin-ms9o

- Collaborators are a plain `Repository` keyed by user id. `assigned to: <name>` needs a lookup by `fullName`, which `NamedRepository` can't provide, because it matches on `name`.
- Fixture tasks are REST `Task`s, and the fake `/sync` makes up `responsibleUid`, `addedByUid` and `assignedByUid`. To give assignment scenarios fixture data, let fixture tasks declare those fields.

## Summary of Changes

Added people- and workspace-based filter terms to `plugin/src/filter/`:

- `assigned`, `shared`, `assigned to: me|others|<name>`, `assigned by: me|<name>`, `added by: me|<name>` and `workspace: <name>`. Names match synced collaborators' full names and workspace names (case-insensitive, wildcards, escapes allowed), and a name matching nobody matches no task.
- `accountTerms.ts` resolves each name pattern to ids once per `filterTasks` pass. A task's workspace is inherited from its nearest ancestor project that has one, via a shared `projectAncestry` walk that `##` now uses too.
- Prefix handlers declare whether their argument is a name, so escapes are accepted only there, and prefixes only match unescaped characters.
- Projects gain `shared` and `workspaceId`. Sync items read "" user ids as null, and drop the assigner Todoist fills in on unassigned tasks.
- Schema leniency revised in review: missing fields default, but malformed values now fail the sync visibly rather than being silently replaced (projects here, and `nextWeek`/`dateFormat` from av6k).

Fixture support for these terms is deferred to obsidian-todoist-plugin-o795.
