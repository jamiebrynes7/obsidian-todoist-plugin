---
# obsidian-todoist-plugin-3skp
title: Parity check against a real account
status: todo
type: task
created_at: 2026-12-05T23:04:00Z
updated_at: 2026-12-05T23:04:00Z
parent: obsidian-todoist-plugin-v4ai
blocked_by:
    - obsidian-todoist-plugin-av6k
    - obsidian-todoist-plugin-xhd5
---

**Spec:** `specs/2026-12-05-sync-tasks-local-filters.md` — Decisions (Parity check); Filter grammar to support (unspecified behaviour list); Upstream facts (incremental sync of checked/deleted items)

## What to build

A one-off, maintainer-assisted comparison of REST /tasks/filter results against local evaluation across the grammar, on a real Todoist account. Findings are pinned as unit tests and divergences fixed. The comparison tooling is not kept.

## Acceptance criteria

- [ ] Each unspecified behaviour listed in the spec (case sensitivity, duplicate project names, before/after boundary inclusivity, midnight edges for fixed-timezone dates, wildcard/escape interaction, numeric date order vs date_format) has a unit test pinning the observed Todoist behaviour.
- [ ] How incremental sync reports a completed and a deleted item is observed, and the adapter's handling matches it (with a test).
- [ ] Every grammar row in the spec has been compared at least once, and every divergence found is fixed or recorded as a known gap in the epic.

## Notes

- Needs the maintainer's account and token; cannot run unattended.
