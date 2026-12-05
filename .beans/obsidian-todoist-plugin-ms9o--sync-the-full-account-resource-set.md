---
# obsidian-todoist-plugin-ms9o
title: Sync the full account resource set
status: todo
type: task
priority: normal
created_at: 2026-12-05T23:04:00Z
updated_at: 2026-12-05T23:04:06Z
parent: obsidian-todoist-plugin-v4ai
---

**Spec:** `specs/2026-12-05-sync-tasks-local-filters.md` — Upstream facts; Components (API client, Sync API domain, TodoistAdapter repositories, Fixture mode)

## What to build

One /sync request fetches items, user, collaborators and workspaces alongside projects, sections and labels. The adapter holds them in repositories and applies incremental diffs. User info (premium flag, timezone, week settings, id) comes from the sync user resource, and the separate REST user request goes away. Fixture mode serves the same resources from its fake /sync. Query blocks still render via REST /tasks/filter — no user-visible change.

## Acceptance criteria

- [ ] A sync requests the resource types items, user, collaborators and workspaces in addition to projects, sections, labels.
- [ ] After a full sync, the adapter exposes every active item; an incremental sync that returns an item with checked or is_deleted set removes it, and a changed item replaces the old one.
- [ ] isPremium and the user's timezone are read from the sync user resource; the REST user endpoint is no longer called anywhere.
- [ ] In fixture mode, /sync returns the fixture tasks, a user whose timezone equals the fixture clock's, and collaborators; fixture fetcher tests cover it.

## Constraints

- Existing query blocks render as before (existing tests and UI-evidence scenarios pass).
- Query rendering keeps using REST /tasks/filter until the switch-over ticket.
