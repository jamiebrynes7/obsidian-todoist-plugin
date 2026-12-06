---
# obsidian-todoist-plugin-qdp5
title: 'Filter language core: parser and non-date terms'
status: completed
type: task
priority: normal
created_at: 2026-12-05T23:04:00Z
updated_at: 2026-12-06T16:53:34Z
parent: obsidian-todoist-plugin-v4ai
---

**Spec:** `specs/2026-12-05-sync-tasks-local-filters.md` — Decisions (Parser, Keyword language, Parse errors); Filter grammar to support; Components (Filter module)

## What to build

A pure filter module with no Obsidian or API dependencies: parseFilter turns filter text into an AST or a positioned error; evaluate decides whether a task matches given an evaluation context. This ticket covers the operators and every non-date, non-assignment term. Not wired into the UI yet.

## Acceptance criteria

- [x] Operators | & ! and parentheses parse with Todoist precedence; backslash escapes and * wildcards work in project, section and label names.
- [x] Terms evaluate correctly: p1–p4, no priority, #Project, ##Project (includes sub-projects), /Section, !/*, @label and %label (with wildcards), no labels, search: (all words, any order), subtask, view all, uncompletable.
- [x] A comma-separated filter is rejected with a parse error.
- [x] Malformed filters (unbalanced parentheses, unknown keyword, dangling operator) return an error with a message and the character position of the problem.

## Constraints

- The evaluation context must leave room for date terms (now, timezone, week settings) and assignment terms (current user, collaborators, workspaces) without changing the parse/evaluate signatures.

## Notes

- English keywords only: REST /tasks/filter defaults to English and the plugin never sends lang.

## Summary of Changes

Added `plugin/src/filter/`, a pure Todoist filter module:

- `parseFilter` is a hand-written recursive-descent parser (precedence `!` > `&` > `|`, parentheses, backslash escapes). It returns an AST or an i18n error message with a zero-based character position, and rejects comma lists, dangling operators, unbalanced parentheses, unknown terms and trailing escapes.
- `evaluate(ast, item, ctx)` evaluates against a `SyncItem`. `EvaluationContext` is a plain object (projects and sections readers today) that later tickets extend with now/user/collaborators/workspaces without changing signatures.
- `namePattern.ts` matches project, section and label names whole and case-insensitively, with `*` wildcards, in linear time. Regex backtracking blew up on many-wildcard patterns.
- Each character keeps its source offset, so date-phrase errors can point inside a term.
