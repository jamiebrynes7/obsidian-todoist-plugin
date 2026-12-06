---
# obsidian-todoist-plugin-ziml
title: Support the `first day` date phrase
status: todo
type: task
created_at: 2026-12-06T17:33:43Z
updated_at: 2026-12-06T17:33:43Z
parent: obsidian-todoist-plugin-v4ai
blocked_by:
    - obsidian-todoist-plugin-3skp
---

Spawned by obsidian-todoist-plugin-av6k.

The Todoist help page lists `date before: first day` as "dated within the current calendar month", but doesn't define `first day` itself; it reads as the 1st of next month. av6k left it a parse error (`unsupported date phrase`) until the parity check (obsidian-todoist-plugin-3skp) shows what Todoist actually does.

## Acceptance criteria

- [ ] `first day` parses as a date phrase anchor in `plugin/src/filter/datePhrase.ts` and resolves per the parity check's findings.
- [ ] Tests pin its behaviour, including on the 1st of a month.
