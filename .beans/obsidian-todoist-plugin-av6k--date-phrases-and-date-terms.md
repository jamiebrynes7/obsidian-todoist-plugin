---
# obsidian-todoist-plugin-av6k
title: Date phrases and date terms
status: todo
type: task
priority: normal
created_at: 2026-12-05T23:04:00Z
updated_at: 2026-12-06T16:40:41Z
parent: obsidian-todoist-plugin-v4ai
blocked_by:
    - obsidian-todoist-plugin-qdp5
---

**Spec:** `specs/2026-12-05-sync-tasks-local-filters.md` — Decisions (Date phrases, Timezone); Filter grammar to support (Dates, Due/deadline, Created); Upstream facts (due date kinds)

## What to build

A hand-written date-phrase parser that resolves a phrase against now and the user's timezone, and every date-based filter term on top of it, evaluated in the Todoist user's timezone.

## Acceptance criteria

- [ ] today, tomorrow, yesterday, weekday names, overdue / over due / od, no date, no time, recurring, N days, -N days and next N days evaluate correctly.
- [ ] date:, date before:, date after:, due:, due before:, due after: (falling back to the deadline when a task has no date), deadline:, deadline before:, deadline after:, no deadline, created:, created before:, created after: evaluate correctly.
- [ ] Phrases parse: absolute dates (Jan 3, 10/5/2022, Oct 5th 2022, with an optional time), weekdays, relative offsets (+4 hours, in 1 minute, -365 days), next week, first day; week-relative phrases honour the user's start_day / next_week.
- [ ] All-day, floating and fixed-timezone due dates are compared correctly when the user's timezone differs from the machine's; tests cover a DST transition and the minutes either side of midnight.
- [ ] An unsupported date phrase is a parse error with a position.

## Notes

- Now comes from the injectable clock, so fixture mode stays frozen.

## Notes from obsidian-todoist-plugin-ms9o

- The user schema carries only `id`, `isPremium` and `tzInfo.timezone`. Add `start_day`, `next_week` and `date_format` here, when week-relative phrases and numeric dates need them. They were left out because a strict field that nothing reads can fail the whole sync.
- `tz_info.timezone` may be a fixed offset such as `GMT +10:00` rather than an IANA name. `date_format` is 0 for DD-MM-YYYY and 1 for MM-DD-YYYY. Normalise both at the schema boundary so consumers get values they can use directly (design review of ms9o).

## Notes from qdp5

- `classifyTerm` in `plugin/src/filter/parse.ts` handles `search:` as a one-off prefix branch. This ticket adds a dozen prefix terms (`date:`, `due before:`, …): replace the branch with one longest-prefix table of handlers that receive the remaining `TermChar`s, and decide there once that keywords/prefixes only match unescaped characters.
- `TermChar.offset` records each character's source offset so phrase-parse errors can point inside the term, not just at its start.
- Prefer a fixed `now` in `EvaluationContext`, built once per evaluation pass, over a clock read per term, so one pass can't straddle midnight.
