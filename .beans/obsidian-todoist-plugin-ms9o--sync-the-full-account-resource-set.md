---
# obsidian-todoist-plugin-ms9o
title: Sync the full account resource set
status: completed
type: task
priority: normal
created_at: 2026-12-05T23:04:00Z
updated_at: 2026-12-06T13:06:50Z
parent: obsidian-todoist-plugin-v4ai
---

**Spec:** `specs/2026-12-05-sync-tasks-local-filters.md` — Upstream facts; Components (API client, Sync API domain, TodoistAdapter repositories, Fixture mode)

## What to build

One /sync request fetches items, user, collaborators and workspaces alongside projects, sections and labels. The adapter holds them in repositories and applies incremental diffs. User info (premium flag, timezone, week settings, id) comes from the sync user resource, and the sync path no longer makes a separate REST user request. Fixture mode serves the same resources from its fake /sync. Query blocks still render via REST /tasks/filter — no user-visible change.

## Acceptance criteria

- [x] A sync requests the resource types items, user, collaborators and workspaces in addition to projects, sections, labels.
- [x] After a full sync, the adapter exposes every active item; an incremental sync that returns an item with checked or is_deleted set removes it, and a changed item replaces the old one.
- [x] isPremium and the user's timezone are read from the sync user resource; the sync path no longer calls the REST user endpoint (token validation in settings still uses it as a cheap auth check).
- [x] In fixture mode, /sync returns the fixture tasks, a user whose timezone equals the fixture clock's, and collaborators; fixture fetcher tests cover it.

## Constraints

- Existing query blocks render as before (existing tests and UI-evidence scenarios pass).
- Query rendering keeps using REST /tasks/filter until the switch-over ticket.

## Summary of Changes

- One `/sync` request now fetches items, the user, collaborators and workspaces alongside projects, sections and labels. Missing resources in a response default to empty.
- `Repository` takes a removal rule (default `isDeleted`), and name lookup moved to `NamedRepository`. Tasks are a `Repository` that also drops completed items, and collaborators and workspaces are repositories too. `data()` exposes all of them.
- The adapter's readiness is a `SyncState`: `unsynced`, or `synced` carrying the user. A first sync that fails, or that returns no user, leaves it `unsynced` and applies nothing. Previously the adapter reported itself ready after a failed first sync.
- The user schema holds only `id`, `isPremium` and `tzInfo.timezone`, so fields nothing reads yet can't fail the whole sync. `getUser` became `checkToken`, used only by the settings token check.
- Fixture mode serves the new resources from `/sync` (the user's timezone comes from the fixture clock), and reports closed tasks as `checked`.
- Verified against the live API in the test vault: full and incremental sync, the token check, REST query blocks, and creating, syncing and closing real tasks.
