# Fixture mode

Date: 2026-12-05

## Purpose

Make the plugin render the same thing every time in the local test vault, so screenshots taken for review can be compared across runs and machines. Fixture mode replaces the Todoist API with a fixed, in-repo data set and freezes the clock, timezone and locale the plugin sees.

It is a prerequisite for a later "producing UI evidence" skill (modelled on `../obelus/.claude/skills/producing-ui-evidence`), which will define scenario notes, capture before/after screenshots through the Obsidian CLI, and run a plannotator acceptance pass. Scenario notes and the skill are out of scope here.

### Success criteria

- A fixture-mode build, loaded into `test-vault/`, renders query blocks from the fixture data set with no token configured and no network request to Todoist.
- Two captures of the same note in a fixture-mode build are identical regardless of the wall clock, the machine's timezone, or its locale.
- A production build (`npm run build`) contains no fixture code or fixture data.

### Out of scope

- Completed-task blocks and the `/tasks/completed/...` endpoint. They are not on master; whoever rebuilds that feature adds the endpoint to the fake API and data to the fixture set.
- Scenario notes, syncing them into the test vault, and the UI-evidence skill.
- Recording fixtures from a live account.

## Decisions

| Decision | Choice |
| --- | --- |
| Fixture model | A domain-level data set, served as API-shaped responses by a fake `WebFetcher`. The real `TodoistApiClient` and its zod validation still run. |
| Activation | A build-time flag. `npm run dev:fixtures` builds a fixture-mode dev build into the test vault; `npm run dev` stays live. Production builds replace the flag with `false` so the fixture branch and its imports are tree-shaken out. |
| Selection | One global fixture set. No runtime switching. |
| Clock | A frozen instant plus an IANA timezone, declared by the fixture set. |
| Locale | Pinned by the fixture set alongside the timezone. |
| Writes | Applied to in-memory state, reset when the plugin reloads. |
| Storage | Committed TypeScript modules in the plugin source, typed against the API domain types and type-checked by `npm run check`. |
| Unknown filter | An API error (HTTP 400) whose body names the missing filter. |
| Token | Bypassed: fixture mode never reads the token or shows onboarding. |

## Architecture

```
build flag ──► API client factory ──► TodoistApiClient(token, fetcher)
                    │                        │
                    │ fixture mode            ▼
                    └──► FixtureFetcher ◄── fixture set (TS module)
                                                │
infra/time.ts, infra/locale.ts ◄── frozen instant / timezone / locale
```

### Build flag

A compile-time constant, injected through the existing `@rollup/plugin-replace` setup (the same mechanism as `SYNC_WITH_TODOIST_BUILD_STAMP`). It is `true` only when the build is run with the fixture environment variable set (wired into a `dev:fixtures` npm script that otherwise matches `dev`). Every fixture-only code path is guarded by this constant so that, when it is `false`, the bundler drops the guarded branch and everything only it imports.

### API client factory

Today the client is constructed with `new TodoistApiClient(token, new ObsidianFetcher())` in three places: plugin load (`index.ts`, both the stored-token and onboarding paths), `services/token.ts`, and the settings `TokenChecker`. These all go through one factory.

- **Live mode:** unchanged behaviour: real token, `ObsidianFetcher`.
- **Fixture mode:** returns a client backed by the `FixtureFetcher` with a placeholder token. Plugin load skips the token read and onboarding and initialises the data layer directly. The `FixtureFetcher` is the only fetcher in a fixture build's client path, so no request can reach Todoist.

### Fixture set

A single TypeScript module (it may import from sibling modules for organisation) exporting one value with this shape:

```ts
type FixtureSet = {
  clock: { instant: string; timezone: string; locale: string }; // ISO-8601 instant, IANA zone, BCP 47 tag
  user: UserInfo;
  projects: Project[];
  sections: Section[];
  labels: Label[];
  tasks: Task[];
  filters: Record<string, TaskId[]>; // exact filter string -> task ids, in result order
};
```

The entity types are the existing API domain types, so the compiler rejects fixtures that drift from the schemas. Dates in tasks may be computed relative to `clock.instant`.

Because there is one global set shared by every future scenario, a task only shows up in a block when it is listed under that block's exact filter string. Adding tasks for a new scenario therefore does not change existing ones unless an existing filter's list is edited.

**Starter data set:** covers the main render states: several projects with sections and nested sub-projects, labels, all four priorities, due dates that are today, overdue, tomorrow, within the next week and later this year, a due date with a time, a deadline, subtasks, descriptions, and long content. It comes with a handful of filters selecting meaningful subsets, enough for the later skill to build scenarios on without first editing the data.

### FixtureFetcher

Implements `WebFetcher`. It holds a mutable working copy of the fixture set, created when the fetcher is constructed. That happens on plugin load, so a plugin reload restores the original data. It parses each request's method, path and query and answers as the Todoist v1 API would:

| Request | Response |
| --- | --- |
| `GET /tasks/filter?query=<q>` | The tasks listed under `filters[q]`, in that order, minus any closed in this session, as a single page (`next_cursor: null`). If `q` is not in `filters`: HTTP 400 with a body naming the filter. |
| `GET /tasks` | All open tasks, single page. |
| `POST /sync` | A full sync every time: all projects, sections and labels, with a fixed sync token. |
| `GET /user` | `user`. |
| `POST /tasks/{id}/close` | Marks the task closed so later filter and task responses omit it. Unknown id: HTTP 404. |
| `POST /tasks` | Builds a task from the request body with a generated id and returns it. It belongs to no filter, so it does not appear in any block. |
| Anything else | HTTP 404 with a body naming the request, so a missing endpoint surfaces as an error, not as silent behaviour. |

Responses are serialised in the API's wire format (snake_case JSON), so the client's real parsing path runs.

### Clock and locale

`infra/time.ts` (`today`, `now`, `timezone`) and `infra/locale.ts` (`locale`) return values derived from the fixture set's `clock` when fixture mode is on, and their current behaviour otherwise. Code that bypasses them gets routed through them:

- The "last refreshed" timestamp in `ui/query/QueryRoot.tsx` (`new Date()`) takes its time from `infra/time.ts`.
- Its display in `ui/query/QueryHeader.tsx` (`toLocaleString()`) formats using the pinned locale and timezone.

The due-date and deadline formatters already pass `locale()` and `timezone()` to `Intl.DateTimeFormat`, so they pick up the pinned values without changes. The plugin's UI language still follows Obsidian's language setting, which the test vault controls.

## Data flow

1. Plugin load reads the build flag. In fixture mode the factory hands the data layer a client backed by a fresh `FixtureFetcher`, and the data layer initialises as it would after a successful token read.
2. The data layer's metadata sync and user fetch hit `/sync` and `/user`. Query blocks subscribe with their filter strings and hit `/tasks/filter`.
3. Completing a task in the UI posts `/tasks/{id}/close`, which updates the working copy. The block's next refresh omits the task.
4. Date labels and timestamps are computed from the frozen instant, timezone and locale.

## Error handling

| Failure | Behaviour |
| --- | --- |
| Block filter not in the fixture's `filters` | HTTP 400 naming the filter. The block shows the plugin's normal API-error state. |
| Request to an endpoint the fake does not implement | HTTP 404 naming the request, surfacing through the normal error path. |
| Close on an unknown task id | HTTP 404. |
| Fixture data that does not match the domain types | Compile error in `npm run check`. Anything the types cannot express is still validated by the client's zod parsing at runtime, surfacing as a normal parse error. |

## Testing seams

- **Vitest, `FixtureFetcher` through `TodoistApiClient`:** exercising the fake through the real client verifies both the response shapes and the behaviour. Cover filter lookup and ordering, unknown filter → `TodoistApiError` with status 400, close removing a task from later results, create returning a valid task, full sync contents, and unknown endpoint → 404. Tests construct their own small fixture sets and do not depend on the starter data.
- **Vitest, clock and locale:** with fixture mode forced on, `today`, `now`, `timezone` and `locale` return the pinned values. Off, they keep current behaviour (existing tests continue to pass).
- **`npm run check`:** type-checks the starter fixture set against the domain types.
- **Build check:** after `npm run build`, the production bundle contains no fixture code. Check by searching `main.js` for a distinctive string from the fixture module and the fake fetcher.
- **Manual, in the test vault:** a `dev:fixtures` build renders the starter filters with no token present, and two screenshots of the same note taken with different system timezones match.
