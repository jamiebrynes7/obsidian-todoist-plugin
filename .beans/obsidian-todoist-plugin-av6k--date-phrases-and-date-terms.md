---
# obsidian-todoist-plugin-av6k
title: Date phrases and date terms
status: completed
type: task
priority: normal
created_at: 2026-12-05T23:04:00Z
updated_at: 2026-12-06T17:33:43Z
parent: obsidian-todoist-plugin-v4ai
blocked_by:
    - obsidian-todoist-plugin-qdp5
---

**Spec:** `specs/2026-12-05-sync-tasks-local-filters.md` — Decisions (Date phrases, Timezone); Filter grammar to support (Dates, Due/deadline, Created); Upstream facts (due date kinds)

## What to build

A hand-written date-phrase parser that resolves a phrase against now and the user's timezone, and every date-based filter term on top of it, evaluated in the Todoist user's timezone.

## Acceptance criteria

- [x] today, tomorrow, yesterday, weekday names, overdue / over due / od, no date, no time, recurring, N days, -N days and next N days evaluate correctly.
- [x] date:, date before:, date after:, due:, due before:, due after: (falling back to the deadline when a task has no date), deadline:, deadline before:, deadline after:, no deadline, created:, created before:, created after: evaluate correctly.
- [x] Phrases parse: absolute dates (Jan 3, 10/5/2022, Oct 5th 2022, with an optional time), weekdays, relative offsets (+4 hours, +30 minutes, in 1 minute, -365 days), next week, offsets from another phrase (1 week after next week), and `at` times (today at 2pm); week-relative phrases honour the user's next_week setting.
- [x] All-day, floating and fixed-timezone due dates are compared correctly in the clock's (machine's) timezone, independent of the Todoist account's; tests cover a DST transition and the minutes either side of midnight.
- [x] An unsupported date phrase is a parse error with a position.

## Notes

- Now comes from the injectable clock, so fixture mode stays frozen.

## Notes from obsidian-todoist-plugin-ms9o

- The user schema carries only `id`, `isPremium` and `tzInfo.timezone`. Add `start_day`, `next_week` and `date_format` here, when week-relative phrases and numeric dates need them. They were left out because a strict field that nothing reads can fail the whole sync.
- `tz_info.timezone` may be a fixed offset such as `GMT +10:00` rather than an IANA name. `date_format` is 0 for DD-MM-YYYY and 1 for MM-DD-YYYY. Normalise both at the schema boundary so consumers get values they can use directly (design review of ms9o).

## Notes from qdp5

- `classifyTerm` in `plugin/src/filter/parse.ts` handles `search:` as a one-off prefix branch. This ticket adds a dozen prefix terms (`date:`, `due before:`, …): replace the branch with one longest-prefix table of handlers that receive the remaining `TermChar`s, and decide there once that keywords/prefixes only match unescaped characters.
- `TermChar.offset` records each character's source offset so phrase-parse errors can point inside the term, not just at its start.
- Prefer a fixed `now` in `EvaluationContext`, built once per evaluation pass, over a clock read per term, so one pass can't straddle midnight.

## Decisions (2026-12-06, with the maintainer)

- Cover every phrase form on the help page, including `<N unit> before/after <phrase>` and `<phrase> at <time>`.
- `first day` is deferred until the parity check shows what Todoist does; until then it is a parse error.
- Undocumented semantics, pinned for the parity check: `N days`/`next N days` = today through today+N−1, excluding overdue; `-N days` = the past N days up to and including today; a weekday name = its next occurrence, today included; `before:`/`after:` exclude the boundary (day phrases compare by calendar day, phrases with a time by instant); `next week` = the next occurrence of the user's Next week day; `start_day` only where a phrase needs a week start.

- Revised in review: dates are evaluated in the machine's timezone (the clock's), not the Todoist account's, so filters agree with how dates render. The spec's Timezone decision is updated.
- Evaluation is batched: `filterTasks(ast, items, ctx)` replaces per-task `evaluate` and resolves each date phrase once per pass.

## Summary of Changes

Added date phrases and every date-based filter term to `plugin/src/filter/`:

- `datePhrase.ts` parses phrases without user context: day words, weekdays, `next week`, month-day and numeric dates (order resolved later from the account's date format), offsets from now (capped at four digits), offsets from another phrase, and `at`/bare times. Dates the parser can prove invalid are positioned parse errors.
- `datePoint.ts` resolves phrases against `now` and reads task dates (all-day, floating, fixed) as a calendar day or an instant, comparing by day or by minute.
- `dateTerms.ts` evaluates `date:`/`due:`/`deadline:`/`created:` with `before:`/`after:`, `overdue`, `no date`, `no time`, `recurring`, `no deadline`, day windows and bare phrases.
- `parse.ts` replaces the one-off `search:` branch with a prefix handler table.
- Evaluation is batched: `filterTasks(ast, items, ctx)` resolves each phrase once per pass.
- Dates are evaluated in the clock's (machine's) timezone, so filtering agrees with rendering; the spec's Timezone decision is revised accordingly.
- The user schema gains `nextWeek` and `dateFormat` (normalised to "dmy"/"mdy"), falling back to defaults rather than failing a sync.

`first day` is deferred to obsidian-todoist-plugin-ziml.
