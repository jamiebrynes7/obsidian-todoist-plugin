---
# obsidian-todoist-plugin-v4ai
title: Sync tasks and evaluate filters locally
status: todo
type: epic
created_at: 2026-12-05T23:04:00Z
updated_at: 2026-12-05T23:04:00Z
---

**Goal:** Fetch tasks through one periodic Sync API call and evaluate Todoist filters locally, instead of each query block calling REST /tasks/filter.

**Spec:** specs/2026-12-05-sync-tasks-local-filters.md

**Testing seam:** Vitest unit tests on the pure filter module (parser, evaluator, date phrases) and the adapter tests in the data layer; fixture mode + the producing-ui-evidence scenarios for rendered output.

**Precondition:** Ticket "Parity check against a real account" needs the maintainer's Todoist account and cannot run unattended.
