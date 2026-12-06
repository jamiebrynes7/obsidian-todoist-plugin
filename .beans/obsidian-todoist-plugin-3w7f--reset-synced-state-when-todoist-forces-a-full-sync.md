---
# obsidian-todoist-plugin-3w7f
title: Reset synced state when Todoist forces a full sync
status: todo
type: task
created_at: 2026-12-06T12:55:22Z
updated_at: 2026-12-06T12:55:22Z
parent: obsidian-todoist-plugin-v4ai
blocking:
    - obsidian-todoist-plugin-gb1q
---

**Spec:** `specs/2026-12-05-sync-tasks-local-filters.md` — Data flow; Upstream facts

## What to build

Todoist can answer an incremental `/sync` with a full sync (`full_sync: true`), for example after invalidating the sync token. Today the adapter merges every response onto its existing state, so anything deleted while the token was invalid would stay in memory indefinitely. Once query blocks evaluate filters against synced tasks, those would show up as ghost tasks. When a response is a full sync, the adapter replaces its synced state instead of merging into it.

Raised by the code review of obsidian-todoist-plugin-ms9o.

## Acceptance criteria

- [ ] A sync response marked as a full sync replaces the synced tasks, projects, sections, labels, collaborators and workspaces rather than merging into them: an entity present before but absent from the full response is gone afterwards.
- [ ] An incremental response still merges as before.
- [ ] Covered by adapter tests.
