---
# obsidian-todoist-plugin-qt0d
title: Sync failure resilience and status bar icon
status: todo
type: task
created_at: 2026-12-05T23:04:00Z
updated_at: 2026-12-05T23:04:00Z
parent: obsidian-todoist-plugin-v4ai
blocked_by:
    - obsidian-todoist-plugin-gb1q
---

**Spec:** `specs/2026-12-05-sync-tasks-local-filters.md` — Decisions (Sync failure, Sync status UI); Error handling; Components (Status bar item)

## What to build

Sync failures no longer blank query blocks, and a global status-bar icon shows sync state.

## Acceptance criteria

- [ ] After at least one successful sync, a network or 5xx failure leaves every block showing its last results.
- [ ] Before any successful sync, a failure shows the existing error display; a 401 or 403 shows the unauthorized/forbidden error at any time.
- [ ] A 429 delays the next sync attempt until retry_after has passed.
- [ ] A status-bar icon shows syncing, synced (tooltip: last sync time) and failed (tooltip: error and last success time); clicking it starts a sync. All strings via i18n.
- [ ] Concurrent sync triggers (loop tick, refresh button, status-bar click, write) coalesce into the in-flight sync.
