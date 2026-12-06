---
# obsidian-todoist-plugin-gb1q
title: Query blocks render from synced data
status: todo
type: task
priority: normal
created_at: 2026-12-05T23:04:00Z
updated_at: 2026-12-06T17:32:45Z
parent: obsidian-todoist-plugin-v4ai
blocked_by:
    - obsidian-todoist-plugin-ms9o
    - obsidian-todoist-plugin-3skp
---

**Spec:** `specs/2026-12-05-sync-tasks-local-filters.md` — Decisions (Sync cadence, Settings, Rollout, Parse errors, Block header); Components (Sync loop, Query parsing, Settings, Fixture mode); Data flow

## What to build

The switch-over: query blocks evaluate their filter locally against synced data, driven by one global sync loop. The REST task-filter path is removed.

## Acceptance criteria

- [ ] With several query blocks open, each interval issues exactly one /sync request and no /tasks/filter requests.
- [ ] An invalid filter shows the query error display with the parse message and position, without waiting for a sync.
- [ ] The sync loop runs whenever a token is configured, at the interval setting (default 60s); the old metadata interval and per-block intervals are gone.
- [ ] A settings migration removes the auto-refresh toggle; the settings UI no longer shows it and describes the interval as the sync interval (all strings via i18n).
- [ ] A query block using autorefresh still renders and shows a deprecation warning.
- [ ] A block's refresh button triggers the global sync, and its timestamp shows the last successful sync.
- [ ] Creating a task triggers a sync and the task appears in matching blocks; closing a task removes it immediately and triggers a sync.
- [ ] The REST task-fetching method, the fixture /tasks/filter route and the fixture filters map are removed; existing UI-evidence scenarios still render.

## Notes from obsidian-todoist-plugin-ms9o

- REST v1 returns the same item shape (`ItemSyncView`) as sync. Once `/tasks/filter` and the fixture REST task routes are gone, merge `taskSchema` and `syncItemSchema` into one item schema, and let fixture tasks declare the full item shape.

## Notes from av6k

- Evaluate with `filterTasks(ast, items, ctx)`, building `ctx.now` from the injectable clock (`src/infra/time.ts`) once per pass. Its timezone is the evaluation timezone (the machine's), matching the renderer.
