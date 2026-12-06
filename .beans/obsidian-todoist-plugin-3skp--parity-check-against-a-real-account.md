---
# obsidian-todoist-plugin-3skp
title: Parity check against a real account
status: todo
type: task
priority: normal
created_at: 2026-12-05T23:04:00Z
updated_at: 2026-12-06T17:50:59Z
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

## Notes from obsidian-todoist-plugin-ms9o

Also settle against real `/sync` payloads:
- Does Todoist report collaborator removal through `collaborator_states` (per project, `state: active|deleted`) rather than `is_deleted` on the collaborator? If so, model collaborators on it.
- Do workspaces always include `is_deleted`? (The schema now defaults it to false.)
- Do sync items always carry `due`, `duration` and `deadline` as `null` rather than leaving them out? A missing key fails the whole sync.
- When does an incremental request come back with `full_sync: true`?

- Observed live in ms9o's test run: after closing a task (and implicitly its subtask) through REST, the next incremental sync removed both from the adapter. That confirms completions arrive in a form the removal rule handles. Whether that form is `checked: true` or something else is still unrecorded.

## Behaviours to pin from qdp5

The filter core (qdp5) chose these without upstream confirmation; check them against REST /tasks/filter:

- Names (projects, sections, labels) and keywords match case-insensitively.
- Whitespace between a sigil and its name is ignored (`# Work` = `#Work`).
- Escaped characters in keyword or `search:` terms are rejected as unknown terms (e.g. `search: a\ b`).
- `search:` matches task content only, not the description.
- `!/*` matches a task whose section id isn't in the synced sections.

## Behaviours to pin from av6k

Run the check with the machine's timezone set to the Todoist account's: the plugin evaluates dates in the machine's timezone (spec Timezone decision), Todoist in the account's.

Chosen without upstream confirmation:
- `N days` / `next N days` = today through today+N−1, excluding overdue; `-N days` = the past N days up to and including today.
- A weekday name = its next occurrence, today included; `next week` = the next occurrence of the Next week day, never today.
- `before:`/`after:` exclude the boundary; day phrases compare by calendar day, phrases with a time by minute; an all-day date against a time counts as the start of its day.
- A bare date phrase (`tomorrow`, `Jan 3`) means `date: <phrase>`; year-less dates use the current year; numeric dates follow the account's date format.
- `no time` = has a date without a time (recurring tasks included).
- `first day`: unsupported until this check shows its meaning.

## Behaviours to pin from xhd5

- Whether the current user appears in synced collaborators: `assigned to: <my own name>` only matches if so (`assigned to: me` always works).
- `assigned by:` only matches assigned tasks; the assigner Todoist fills in on unassigned tasks is dropped.
- `shared` reads the task's own project's `shared` flag; sub-projects of a shared project aren't assumed shared.
- Whether sub-projects carry `workspace_id` (the plugin inherits it from ancestors in case they don't).
- `workspace_id` arrives as a string in Sync (REST docs show an integer); a number would now fail the sync.
