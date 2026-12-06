# Sync tasks and evaluate filters locally

Date: 2026-12-05
Supersedes: specs/2026-12-05-fixture-mode.md §Decisions ("Fixture model": the hand-mapped `filters` table)

## Purpose

Every rendered query block currently fetches its own tasks from REST `GET /tasks/filter`. With auto-refresh on, that is one request per block per interval. Move task data onto the Sync API instead: one periodic `/sync` keeps an in-memory copy of the account, and every block evaluates its filter locally against that copy. That makes request volume independent of how many blocks are open. It also lets every block show consistent data from the same instant.

The cost is that Todoist no longer evaluates filters for us. The plugin must implement the Todoist filter language itself.

### Success criteria

- With any number of query blocks open, the plugin issues one `/sync` request per sync interval and no `/tasks/filter` requests.
- Every English filter that REST `/tasks/filter` accepts today returns the same tasks when evaluated locally. Comma-separated lists, which REST also rejects, are the one exception.
- A failed sync leaves blocks showing their last results, and the failure is visible in the status bar.

### Out of scope

- Comma-separated filter lists (`today, overdue`). They stay a parse error, as REST returns today, and may be supported later.
- Non-English filter keywords (see Decisions).
- Persisting synced data between Obsidian sessions.
- Moving writes (create/close task) onto Sync API commands.
- Completed tasks. Todoist filters cannot match them either.

## Decisions

| Decision | Choice |
| --- | --- |
| Filter coverage | Full parity with the Todoist filter grammar (catalogue below), except comma lists. No fallback to REST `/tasks/filter`. |
| Keyword language | English only. REST `/tasks/filter` takes an optional `lang` param defaulting to English, and the plugin has never sent it, so every existing query block is already English. |
| Parser | Hand-written: tokenizer → recursive-descent parser → AST → evaluator. No new dependency. |
| Date phrases | A hand-written phrase parser covering the forms Todoist documents. Unsupported phrases are parse errors. |
| Timezone | Dates are evaluated in the machine's timezone, the one "now" comes from via the injectable clock (`src/infra/time.ts`), so fixture mode stays frozen and filtering agrees with how dates are rendered. This diverges from Todoist, which evaluates in the account timezone, only when the two differ; the parity check runs with them equal. (Revised 2026-12-06, av6k: originally the Todoist user's timezone.) |
| Parse errors | The filter is parsed when the code block is parsed, before subscribing. Errors appear in the existing query-error UI with the offending position. |
| Sync cadence | One global loop that always runs while a token is configured: a full sync at startup, then an incremental sync every N seconds. |
| Settings | Remove `autoRefreshToggle` with a settings migration. Keep `autoRefreshInterval`, default 60s, as the sync interval. The per-query `autorefresh` option still parses but is ignored and gives a deprecation warning. |
| Persistence | In memory only. Each session starts with a full sync. |
| Rollout | Replaces the REST task path outright. No feature toggle. |
| Sync failure | Blocks keep their last good results. The error display appears only if no sync has ever succeeded, or on 401/403. |
| Sync status UI | A global icon in Obsidian's status bar shows syncing, synced (tooltip: last sync time) or failed (tooltip: error and last success). Clicking it starts a sync. |
| Block header | Keep the refresh button and timestamp. The button triggers the global sync, and the timestamp shows the last successful sync. |
| Parity check | A one-off manual check against a real account settles behaviour the docs leave unspecified. Results are pinned as unit tests. No maintained differential script. |

## Upstream facts

Verified against https://developer.todoist.com/api/v1/ and https://todoist.com/help/articles/introduction-to-filters-V98wIH on 2026-12-05.

**Sync `items`.** These use the same field names as the REST v1 task object, so the existing `taskSchema` fields carry over. Sync adds `checked`, `is_deleted`, `responsible_uid`, `added_by_uid`, `assigned_by_uid`, `user_id`, `updated_at`, `completed_at`. A full sync (`sync_token=*`) returns active items only. The docs don't say how incremental sync reports a completion or deletion. The expected form is the item returned with `checked: true` or `is_deleted: true`, and the repository drops either one. Confirm this during the parity check.

**Other resources needed.**
- `user`: `id`, `tz_info.timezone`, `is_premium`, `start_day`, `next_week`. This replaces the separate REST `GET /user` call.
- `collaborators`: needed for `assigned to:` / `assigned by:` / `added by:` names.
- `workspaces`: needed for `workspace:`.
- `projects`, `sections`, `labels`: as today.

**Limits.** Per user per 15 minutes: 100 full syncs and 1000 partial syncs. `/sync` has no pagination. A 429 response carries `retry_after`.

**Due dates come in three kinds.** All-day (`"2026-12-01"`), floating (local datetime, `timezone: null`) and fixed (UTC `…Z` plus `timezone`). Floating dates are read in the evaluation timezone (see Decisions).

## Filter grammar to support

| Area | Terms |
| --- | --- |
| Operators | `\|`, `&`, `!`, `( )`, `\` escapes, `*` wildcards in names |
| Dates | `today`, `tomorrow`, `yesterday`, weekday names, `date:`, `date before:`, `date after:`, `N days`, `-N days`, `next N days`, `overdue` / `over due` / `od`, `no date`, `no time`, `recurring` |
| Due/deadline | `due:`, `due before:`, `due after:` (match the deadline when there's no date), `no deadline`, `deadline:`, `deadline before:`, `deadline after:` |
| Created | `created:`, `created before:`, `created after:` |
| Priority | `p1`–`p4`, `no priority` |
| Projects/sections | `#Name`, `##Name` (includes sub-projects), `/Section`, `!/*`, `workspace:` |
| Labels | `@name`, `%name`, wildcards, `no labels` |
| Search | `search:` (all words, any order) |
| Assignment | `assigned`, `assigned to: me\|others\|<name>`, `assigned by: me\|<name>`, `added by: me\|<name>`, `shared` |
| Other | `subtask`, `view all`, `uncompletable` |

Date phrases after `date:`-style terms include absolute dates (`Jan 3`, `10/5/2022`, `Oct 5th 2022`, optionally with a time), weekdays, relative offsets (`+4 hours`, `in 1 minute`, `-365 days`), `next week`, and `first day`. Week-relative phrases use the user's `start_day` / `next_week` settings. The phrase catalogue is the help-centre page as of this date. Anything it doesn't list is out of scope.

Unspecified behaviour that the parity check must settle and pin: case sensitivity of names and keywords; `#Name` when several projects share a name; `date before:` boundary inclusivity; timezone edges around midnight for fixed-timezone due dates; how wildcards interact with escapes; numeric date order (`10/5` as day/month or month/day) and whether it follows the user's `date_format`.

## Architecture

```
SyncLoop ──/sync──▶ TodoistApiClient
   │ applies diff
   ▼
Repositories (items, projects, sections, labels, collaborators, workspaces) + user
   │ "data changed"
   ▼
Subscriptions ── each holds a parsed FilterAst ──▶ filterTasks(ast, items, ctx) ──▶ hydrated Task[]
   ▲
QueryRoot (parses filter at code-block parse time)
```

### Components

- **API client.** `sync()` requests the full resource set. `getTasks` and `getUser` are removed. `createTask` and `closeTask` stay on REST.
- **Sync API domain.** Add schemas for items, the user, collaborators and workspaces.
- **TodoistAdapter.**
  - Owns an item repository alongside the existing ones and the sync token.
  - Exposes the sync state (`idle | syncing`, last success time, last error) for the status bar and block headers.
  - After each sync, it re-evaluates every subscription locally. Subscriptions no longer fetch.
  - Closing a task keeps the existing optimistic pending-close behaviour, then triggers a sync.
  - Creating a task triggers a sync.
  - Concurrent sync requests coalesce into the one in flight.
- **Sync loop.** Runs from plugin load. It replaces both the 600s metadata interval in `src/index.ts` and the per-block intervals in `QueryRoot`. It reads the interval from settings, and when a 429 arrives it waits out `retry_after`.
- **Filter module** (new, under `src/query/` or its own directory; the implementer decides). Pure functions with no Obsidian or API dependencies:
  - `parseFilter(text) → { ast } | { error: { message, position } }`
  - `filterTasks(ast, items, ctx) → matching items`, evaluated as one batch so date phrases resolve once per pass. `ctx` provides now (whose timezone is the evaluation timezone), the user's week and date-format settings, the current user id and read access to the repositories (for `##` sub-projects, collaborator names and workspaces).
  - A date-phrase parser that resolves a phrase against `now` and the timezone into an instant or range.
- **Query parsing.** `parseFilter` runs inside the existing code-block parse. A failure there is a query error with a position. The `autorefresh` option produces a deprecation warning through the existing `generateWarnings`.
- **Status bar item.** Registered in the plugin entry point. It renders the adapter's sync state, and clicking it starts a sync. It needs i18n strings.
- **Settings.** A migration removes `autoRefreshToggle`, and the settings UI drops the toggle. The interval control's label and description change to describe the sync interval (i18n).
- **Fixture mode.** The fake fetcher serves items, user (timezone equal to the fixture clock's) and collaborators from `/sync`. The `filters` map, the `/tasks/filter` route and the `GET /user` route are removed. Fixture writes still update the in-memory set, and the next sync returns them.

### Data flow

1. On load with a token, the sync loop runs a full sync. Repositories fill up and the adapter marks itself ready.
2. A query block mounts, its already-parsed AST subscribes, and it is evaluated immediately against current data.
3. Each tick runs an incremental sync and applies the diff. Checked or deleted items are dropped. Then every subscription re-evaluates and pushes results.
4. The refresh button and the status bar icon both call the same sync entry point.

### Error handling

| Failure | Behaviour |
| --- | --- |
| Filter parse error | Query error display with message and position. The block never subscribes. |
| Sync network / 5xx before any success | Blocks show the existing error display. The status bar shows failed. |
| Sync network / 5xx after a success | Blocks keep their results. The status bar shows failed with the last success time. The next tick retries. |
| 401 / 403 | Error display in every block, mapped as today (`Unauthorized` / `Forbidden`). |
| 429 | Treated as a failed sync. The next attempt waits `retry_after`. |
| Item references an unknown project/section/label | Hydrate with the existing "unknown" placeholders, and evaluate against what is known. |
| Write fails | As today. Close rolls back its optimistic removal. |

## Testing seams

- **Filter module unit tests (Vitest).** These are the main seam:
  - the tokenizer and parser, including error positions
  - each grammar term
  - date phrases against a fixed `now` and timezone
  - the behaviours pinned by the parity check
  - DST and midnight edges in a non-UTC timezone
- **Adapter tests** (extending `src/data/index.test.ts`): incremental diffs add, update and drop items; subscriptions re-evaluate after sync; stale data is kept on failure; concurrent syncs coalesce.
- **Fixture fetcher tests**: `/sync` serves items and the user.
- **Fixture mode and UI evidence**: existing scenarios render the same tasks once their filters are evaluated locally. Add a scenario for the status bar states if the evidence skill can capture it.
- **Parity check**: a one-off manual run against a real account, comparing REST `/tasks/filter` with local results across the grammar. Its findings become unit tests, and the check itself is not kept.
