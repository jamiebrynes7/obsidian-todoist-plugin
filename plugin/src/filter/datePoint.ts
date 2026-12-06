import {
  CalendarDate,
  CalendarDateTime,
  type DateTimeDuration,
  fromDate,
  parseDate,
  parseDateTime,
  toCalendarDate,
  toZoned,
  type ZonedDateTime,
} from "@internationalized/date";

import type { IsoWeekday, UserInfo } from "@/api/domain/user";
import type { DateAnchor, DatePhrase, DateUnit, TimeOfDay } from "@/filter/datePhrase";

const daysInWeek = 7;
const monthsInYear = 12;
const millisPerMinute = 60_000;

// A day without a time (all-day dates, day phrases) or an exact instant.
export type DatePoint =
  | { kind: "day"; date: CalendarDate }
  | { kind: "instant"; at: ZonedDateTime };

export type ResolveContext = {
  // Every resolved point shares this instant's timezone.
  now: ZonedDateTime;
  user: Pick<UserInfo, "nextWeek" | "dateFormat">;
};

export type DateResolver = {
  now: ZonedDateTime;
  resolve(phrase: DatePhrase): DatePoint | undefined;
};

// Resolves each phrase at most once; a phrase's value depends only on the context.
export function makeDateResolver(ctx: ResolveContext): DateResolver {
  const resolved = new Map<DatePhrase, DatePoint | undefined>();
  return {
    now: ctx.now,
    resolve: (phrase: DatePhrase): DatePoint | undefined => {
      if (!resolved.has(phrase)) {
        resolved.set(phrase, resolvePhrase(phrase, ctx));
      }
      return resolved.get(phrase);
    },
  };
}

// Undefined when the phrase names a date that doesn't exist, such as 31/4.
export function resolvePhrase(phrase: DatePhrase, ctx: ResolveContext): DatePoint | undefined {
  switch (phrase.kind) {
    case "anchor": {
      const date = resolveAnchor(phrase.anchor, ctx);
      if (date === undefined) {
        return undefined;
      }
      return phrase.time === undefined
        ? { kind: "day", date }
        : { kind: "instant", at: atTime(date, phrase.time, ctx.now.timeZone) };
    }
    case "fromNow":
      return isTimeUnit(phrase.unit)
        ? { kind: "instant", at: ctx.now.add(durationOf(phrase.unit, phrase.amount)) }
        : { kind: "day", date: today(ctx).add(durationOf(phrase.unit, phrase.amount)) };
    case "shifted": {
      const base = resolvePhrase(phrase.base, ctx);
      if (base === undefined) {
        return undefined;
      }
      const duration = durationOf(phrase.unit, phrase.amount);
      if (base.kind === "instant") {
        return { kind: "instant", at: base.at.add(duration) };
      }
      return isTimeUnit(phrase.unit)
        ? { kind: "instant", at: toZoned(base.date, ctx.now.timeZone).add(duration) }
        : { kind: "day", date: base.date.add(duration) };
    }
    default: {
      const _: never = phrase;
      throw new Error("unknown date phrase");
    }
  }
}

export function today(ctx: Pick<ResolveContext, "now">): CalendarDate {
  return toCalendarDate(ctx.now);
}

// All-day ("2026-12-01"), floating ("2026-12-01T09:00:00", read in the user's
// timezone) or fixed ("2026-12-01T09:00:00Z", an instant).
export function parseTaskDate(value: string, timezone: string): DatePoint | undefined {
  try {
    if (!value.includes("T")) {
      return { kind: "day", date: parseDate(value) };
    }
    if (/(Z|[+-]\d{2}:\d{2})$/.test(value)) {
      return parseInstant(value, timezone);
    }
    return { kind: "instant", at: toZoned(parseDateTime(value), timezone) };
  } catch {
    return undefined;
  }
}

// Todoist timestamps can carry microseconds, which parseAbsolute rejects.
export function parseInstant(value: string, timezone: string): DatePoint | undefined {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return undefined;
  }
  return { kind: "instant", at: fromDate(date, timezone) };
}

export function dayOf(point: DatePoint): CalendarDate {
  return point.kind === "day" ? point.date : toCalendarDate(point.at);
}

// Compares by calendar day against a day target, by minute against an instant
// target. An all-day value against an instant counts as the start of its day.
export function comparePoints(value: DatePoint, target: DatePoint, timezone: string): number {
  if (target.kind === "day") {
    return Math.sign(dayOf(value).compare(target.date));
  }
  const at = value.kind === "day" ? toZoned(value.date, timezone) : value.at;
  return Math.sign(toMinute(at) - toMinute(target.at));
}

function toMinute(at: ZonedDateTime): number {
  return Math.floor(at.toDate().getTime() / millisPerMinute);
}

function resolveAnchor(anchor: DateAnchor, ctx: ResolveContext): CalendarDate | undefined {
  const current = today(ctx);
  switch (anchor.kind) {
    case "relativeDay":
      return current.add({ days: anchor.offset });
    case "weekday":
      return current.add({ days: daysUntil(current, anchor.weekday) });
    case "nextWeek":
      return current.add({ days: daysUntil(current, ctx.user.nextWeek) || daysInWeek });
    case "monthDay":
      return makeDate(anchor.year ?? current.year, anchor.month, anchor.day);
    case "numeric": {
      const [day, month] =
        ctx.user.dateFormat === "dmy"
          ? [anchor.first, anchor.second]
          : [anchor.second, anchor.first];
      return makeDate(anchor.year ?? current.year, month, day);
    }
    default: {
      const _: never = anchor;
      throw new Error("unknown date anchor");
    }
  }
}

function makeDate(year: number, month: number, day: number): CalendarDate | undefined {
  if (month < 1 || month > monthsInYear) {
    return undefined;
  }
  const date = new CalendarDate(year, month, day);
  // CalendarDate clamps out-of-range days (31/4 becomes 30/4) instead of failing.
  return date.day === day ? date : undefined;
}

function isoWeekday(date: CalendarDate): IsoWeekday {
  const sundayFirst = date.toDate("UTC").getUTCDay();
  return sundayFirst === 0 ? daysInWeek : sundayFirst;
}

function daysUntil(from: CalendarDate, weekday: IsoWeekday): number {
  return (weekday - isoWeekday(from) + daysInWeek) % daysInWeek;
}

function atTime(date: CalendarDate, time: TimeOfDay, timezone: string): ZonedDateTime {
  const local = new CalendarDateTime(date.year, date.month, date.day, time.hour, time.minute);
  return toZoned(local, timezone);
}

function durationOf(unit: DateUnit, amount: number): DateTimeDuration {
  switch (unit) {
    case "minute":
      return { minutes: amount };
    case "hour":
      return { hours: amount };
    case "day":
      return { days: amount };
    case "week":
      return { weeks: amount };
    case "month":
      return { months: amount };
    case "year":
      return { years: amount };
    default: {
      const _: never = unit;
      throw new Error("unknown date unit");
    }
  }
}

function isTimeUnit(unit: DateUnit): boolean {
  return unit === "minute" || unit === "hour";
}
