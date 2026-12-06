import { parseAbsolute } from "@internationalized/date";
import { describe, expect, it } from "vitest";

import type { SyncItem } from "@/api/domain/task";
import type { UserInfo } from "@/api/domain/user";
import { Repository } from "@/data/repository";
import { makeSyncItem, makeUserInfo } from "@/factories/data";
import { type EvaluationContext, filterTasks } from "@/filter/evaluate";
import { parseFilter } from "@/filter/parse";

// Sunday 6 December 2026, 10:30 in New York. New York is far from both UTC and
// the machine's zone, so a stray local-time computation shows up as a failure.
const timezone = "America/New_York";
const defaultNow = "2026-12-06T15:30:00Z";

const makeContext = (instant = defaultNow, user: Partial<UserInfo> = {}): EvaluationContext => ({
  projects: new Repository(),
  sections: new Repository(),
  collaborators: new Repository(),
  workspaces: new Repository(),
  now: parseAbsolute(instant, timezone),
  user: makeUserInfo({ tzInfo: { timezone }, ...user }),
});

const matches = (filter: string, task: SyncItem, ctx = makeContext()): boolean => {
  const result = parseFilter(filter);
  if ("error" in result) {
    throw new Error(`unexpected parse error for '${filter}': ${result.error.message}`);
  }
  return filterTasks(result.ast, [task], ctx).length === 1;
};

const due = (date: string, isRecurring = false): SyncItem =>
  makeSyncItem({ due: { date, isRecurring }, deadline: null });
const deadline = (date: string): SyncItem => makeSyncItem({ due: null, deadline: { date } });
const created = (addedAt: string): SyncItem => makeSyncItem({ addedAt });
const undated = makeSyncItem({ due: null, deadline: null });

const expectFilter = (filter: string, cases: [SyncItem, boolean][], ctx = makeContext()) => {
  for (const [task, expected] of cases) {
    expect(
      matches(filter, task, ctx),
      `${filter} on ${JSON.stringify(task.due ?? task.deadline)}`,
    ).toBe(expected);
  }
};

describe("single-day terms", () => {
  it.each([
    ["today", "2026-12-06"],
    ["tomorrow", "2026-12-07"],
    ["yesterday", "2026-12-05"],
    ["tod", "2026-12-06"],
    ["tom", "2026-12-07"],
  ])("%s matches %s", (filter, day) => {
    expectFilter(filter, [
      [due(day), true],
      [due(`${day}T23:59:00`), true],
      [due("2026-11-30"), false],
      [undated, false],
    ]);
  });

  it("weekday names match their next occurrence, today included", () => {
    expectFilter("sunday", [
      [due("2026-12-06"), true],
      [due("2026-12-13"), false],
    ]);
    expectFilter("Monday", [
      [due("2026-12-07"), true],
      [due("2026-12-14"), false],
      [due("2026-11-30"), false],
    ]);
    expectFilter("sat", [
      [due("2026-12-12"), true],
      [due("2026-12-05"), false],
    ]);
  });
});

describe("overdue", () => {
  it.each(["overdue", "over due", "od"])("%s matches past dates and past times today", (filter) => {
    expectFilter(filter, [
      [due("2026-12-05"), true],
      [due("2026-12-06"), false],
      [due("2026-12-06T10:00:00"), true],
      [due("2026-12-06T11:00:00"), false],
      [due("2026-12-06T15:00:00Z"), true],
      [due("2026-12-06T16:00:00Z"), false],
      [deadline("2026-12-01"), false],
      [undated, false],
    ]);
  });
});

describe("presence terms", () => {
  it("no date, no time, recurring and no deadline", () => {
    expectFilter("no date", [
      [undated, true],
      [due("2026-12-06"), false],
      [deadline("2026-12-06"), true],
    ]);
    expectFilter("no time", [
      [due("2026-12-06"), true],
      [due("2026-12-06T09:00:00"), false],
      [undated, false],
    ]);
    expectFilter("!no time", [[due("2026-12-06T09:00:00"), true]]);
    expectFilter("recurring", [
      [due("2026-12-06", true), true],
      [due("2026-12-06"), false],
      [undated, false],
    ]);
    expectFilter("no deadline", [
      [undated, true],
      [deadline("2026-12-06"), false],
    ]);
  });
});

describe("day windows", () => {
  it.each(["3 days", "next 3 days"])("%s covers today and the next two days", (filter) => {
    expectFilter(filter, [
      [due("2026-12-05"), false],
      [due("2026-12-06"), true],
      [due("2026-12-08T23:00:00"), true],
      [due("2026-12-09"), false],
      [undated, false],
    ]);
  });

  it("-3 days covers the past two days and today", () => {
    expectFilter("-3 days", [
      [due("2026-12-03"), false],
      [due("2026-12-04"), true],
      [due("2026-12-06"), true],
      [due("2026-12-07"), false],
    ]);
  });
});

describe("date comparisons", () => {
  it("date:, date before: and date after: compare by calendar day for day phrases", () => {
    expectFilter("date: Dec 10", [
      [due("2026-12-10"), true],
      [due("2026-12-10T08:00:00"), true],
      [due("2026-12-11"), false],
    ]);
    expectFilter("date before: today", [
      [due("2026-12-05"), true],
      [due("2026-12-06"), false],
      [due("2026-12-06T00:01:00"), false],
    ]);
    expectFilter("date after: today", [
      [due("2026-12-07"), true],
      [due("2026-12-06T23:59:00"), false],
    ]);
  });

  it("compares by instant when the phrase has a time", () => {
    expectFilter("date before: today at 2pm", [
      [due("2026-12-06T13:59:00"), true],
      [due("2026-12-06T14:00:00"), false],
      // An all-day date counts as the start of its day.
      [due("2026-12-06"), true],
      [due("2026-12-07"), false],
    ]);
    expectFilter("date: today at 2pm", [
      [due("2026-12-06T14:00:00"), true],
      [due("2026-12-06T14:01:00"), false],
    ]);
  });

  it("relative offsets in hours and minutes are instants from now", () => {
    expectFilter("date before: +4 hours", [
      [due("2026-12-06T14:29:00"), true],
      [due("2026-12-06T14:31:00"), false],
      [due("2026-11-01"), true],
    ]);
    expectFilter("date before: in 1 minute", [
      [due("2026-12-06T10:30:00"), true],
      [due("2026-12-06T10:31:00"), false],
    ]);
    expectFilter("date before: +30 minutes", [
      [due("2026-12-06T10:59:00"), true],
      [due("2026-12-06T11:00:00"), false],
    ]);
  });

  it("relative offsets in days and beyond are calendar days", () => {
    expectFilter("date: +2 days", [[due("2026-12-08"), true]]);
    expectFilter("date: 2 days", [[due("2026-12-08T09:00:00"), true]]);
    expectFilter("date after: -1 week", [
      [due("2026-11-30"), true],
      [due("2026-11-29"), false],
    ]);
  });

  it("clamps month arithmetic to the end of a shorter month", () => {
    expectFilter("date: 1 month after Jan 31", [
      [due("2026-02-28"), true],
      [due("2026-03-03"), false],
    ]);
  });

  it("next week resolves to the next occurrence of the user's next-week day", () => {
    const mondays = makeContext(defaultNow, { nextWeek: 1 });
    expectFilter("date: next week", [[due("2026-12-07"), true]], mondays);

    const saturdays = makeContext(defaultNow, { nextWeek: 6 });
    expectFilter("date: next week", [[due("2026-12-12"), true]], saturdays);

    // On the day itself, next week is a week away.
    const onMonday = makeContext("2026-12-07T15:00:00Z", { nextWeek: 1 });
    expectFilter("date: next week", [[due("2026-12-14"), true]], onMonday);
  });

  it("selects next week with a shifted bound", () => {
    expectFilter(
      "(date: next week | date after: next week) & date before: 1 week after next week",
      [
        [due("2026-12-06"), false],
        [due("2026-12-07"), true],
        [due("2026-12-13"), true],
        [due("2026-12-14"), false],
      ],
    );
  });

  it("numeric dates follow the user's date format", () => {
    expectFilter(
      "date: 10/12",
      [[due("2026-12-10"), true]],
      makeContext(defaultNow, { dateFormat: "dmy" }),
    );
    expectFilter(
      "date: 12/10",
      [[due("2026-12-10"), true]],
      makeContext(defaultNow, { dateFormat: "mdy" }),
    );
    expectFilter(
      "date: 10/5/2022",
      [[due("2022-05-10"), true]],
      makeContext(defaultNow, { dateFormat: "dmy" }),
    );
  });

  it("a numeric date that doesn't exist in the user's format matches nothing", () => {
    expectFilter(
      "date: 13/1",
      [[due("2026-01-13"), false]],
      makeContext(defaultNow, { dateFormat: "mdy" }),
    );
    expectFilter(
      "date: 13/1",
      [[due("2026-01-13"), true]],
      makeContext(defaultNow, { dateFormat: "dmy" }),
    );
  });

  it("absolute dates without a year use the current year", () => {
    expectFilter("date: Jan 3", [
      [due("2026-01-03"), true],
      [due("2027-01-03"), false],
    ]);
    expectFilter("date: Oct 5th 2022", [[due("2022-10-05"), true]]);
    expectFilter("date: Oct 5th 5pm", [
      [due("2026-10-05T17:00:00"), true],
      [due("2026-10-05T17:01:00"), false],
    ]);
    expectFilter("date: 5 Oct", [[due("2026-10-05"), true]]);
  });
});

describe("due and deadline", () => {
  it("due: uses the date, falling back to the deadline", () => {
    expectFilter("due: today", [
      [due("2026-12-06"), true],
      [deadline("2026-12-06"), true],
      [
        makeSyncItem({
          due: { date: "2026-12-07", isRecurring: false },
          deadline: { date: "2026-12-06" },
        }),
        false,
      ],
      [undated, false],
    ]);
    expectFilter("due before: tomorrow", [[deadline("2026-12-01"), true]]);
    expectFilter("due after: today", [[deadline("2026-12-20"), true]]);
  });

  it("date: ignores the deadline", () => {
    expectFilter("date: today", [[deadline("2026-12-06"), false]]);
  });

  it("deadline:, deadline before: and deadline after: use only the deadline", () => {
    expectFilter("deadline: today", [
      [deadline("2026-12-06"), true],
      [due("2026-12-06"), false],
    ]);
    expectFilter("deadline after: yesterday & deadline before: in 7 days", [
      [deadline("2026-12-06"), true],
      [deadline("2026-12-12"), true],
      [deadline("2026-12-13"), false],
      [deadline("2026-12-05"), false],
    ]);
  });
});

describe("created", () => {
  it("created:, created before: and created after: use the creation instant", () => {
    expectFilter("created: today", [
      [created("2026-12-06T05:00:00.000000Z"), true],
      // 04:59 UTC is still 5 December in New York.
      [created("2026-12-06T04:59:00.000000Z"), false],
    ]);
    expectFilter("created before: -30 days", [
      [created("2026-11-05T12:00:00Z"), true],
      [created("2026-11-07T12:00:00Z"), false],
    ]);
    expectFilter("created after: -365 days", [
      [created("2026-01-01T00:00:00Z"), true],
      [created("2025-01-01T00:00:00Z"), false],
    ]);
  });
});

describe("timezones", () => {
  it("reads floating times in the user's timezone and fixed times as instants", () => {
    // 23:30 floating is still today; the fixed 04:30Z next day is 23:30 today in New York.
    expectFilter("today", [
      [due("2026-12-06T23:30:00"), true],
      [due("2026-12-07T04:30:00Z"), true],
      [due("2026-12-07T05:00:00Z"), false],
    ]);
  });

  it("evaluates the minutes either side of midnight in the user's timezone", () => {
    const beforeMidnight = makeContext("2026-12-07T04:59:00Z");
    const afterMidnight = makeContext("2026-12-07T05:01:00Z");
    const task = due("2026-12-06");

    expect(matches("today", task, beforeMidnight)).toBe(true);
    expect(matches("overdue", task, beforeMidnight)).toBe(false);
    expect(matches("today", task, afterMidnight)).toBe(false);
    expect(matches("overdue", task, afterMidnight)).toBe(true);
    expect(matches("yesterday", task, afterMidnight)).toBe(true);
  });

  it("adds hours across a DST transition by elapsed time", () => {
    // 01:30 EST on 8 March 2026; clocks jump from 02:00 to 03:00.
    const ctx = makeContext("2026-03-08T06:30:00Z");
    expectFilter(
      "date before: +1 hour",
      [
        [due("2026-03-08T03:29:00"), true],
        [due("2026-03-08T03:31:00"), false],
      ],
      ctx,
    );
  });

  // Local times that don't exist (spring forward) or occur twice (fall back)
  // resolve the same way for task dates and phrases: a gap moves forward by the
  // gap's length, an overlap takes the earlier offset.
  it("reads a floating time in the spring-forward gap as after the gap", () => {
    const ctx = makeContext("2026-03-08T12:00:00Z");
    expectFilter("date before: today at 3:29am", [[due("2026-03-08T02:30:00"), false]], ctx);
    expectFilter("date: today at 3:30am", [[due("2026-03-08T02:30:00"), true]], ctx);
  });

  it("matches an `at` phrase in the gap against the same moved instant", () => {
    const ctx = makeContext("2026-03-08T12:00:00Z");
    expectFilter(
      "date: today at 2:30am",
      [
        [due("2026-03-08T03:30:00"), true],
        [due("2026-03-08T07:30:00Z"), true],
      ],
      ctx,
    );
  });

  it("reads an ambiguous fall-back time as the earlier offset", () => {
    // 1 November 2026: 01:30 happens at 05:30Z (EDT) and again at 06:30Z (EST).
    const ctx = makeContext("2026-11-01T12:00:00Z");
    expectFilter(
      "date: today at 1:30am",
      [
        [due("2026-11-01T05:30:00Z"), true],
        [due("2026-11-01T06:30:00Z"), false],
        [due("2026-11-01T01:30:00"), true],
      ],
      ctx,
    );
  });

  it("keeps calendar-day phrases on the right day across a DST transition", () => {
    const ctx = makeContext("2026-03-08T06:30:00Z");
    expectFilter(
      "tomorrow",
      [
        [due("2026-03-09"), true],
        [due("2026-03-09T00:30:00"), true],
      ],
      ctx,
    );
  });

  it("evaluates in now's timezone, not the Todoist account's", () => {
    const ctx: EvaluationContext = {
      ...makeContext(),
      now: parseAbsolute(defaultNow, "Asia/Tokyo"),
      user: makeUserInfo({ tzInfo: { timezone } }),
    };
    // 00:30 on 7 December in Tokyo, though still 6 December in the account's New York.
    expectFilter(
      "today",
      [
        [due("2026-12-06"), false],
        [due("2026-12-07"), true],
      ],
      ctx,
    );
  });

  it("evaluates in the machine's zone even when the account names another", () => {
    const ctx: EvaluationContext = {
      ...makeContext(),
      user: makeUserInfo({ tzInfo: { timezone: "Asia/Tokyo" } }),
    };
    expectFilter(
      "today",
      [
        [due("2026-12-06"), true],
        [due("2026-12-07"), false],
      ],
      ctx,
    );
  });
});
