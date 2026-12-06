import { CalendarDate } from "@internationalized/date";

import type { IsoWeekday } from "@/api/domain/user";

export type TimeOfDay = { hour: number; minute: number };

export type DateUnit = "minute" | "hour" | "day" | "week" | "month" | "year";

export type DateAnchor =
  | { kind: "relativeDay"; offset: number }
  | { kind: "weekday"; weekday: IsoWeekday }
  | { kind: "nextWeek" }
  | { kind: "monthDay"; month: number; day: number; year: number | undefined }
  // Day/month order is the user's date format, known only at evaluation.
  | { kind: "numeric"; first: number; second: number; year: number | undefined };

export type DatePhrase =
  | { kind: "anchor"; anchor: DateAnchor; time: TimeOfDay | undefined }
  | { kind: "fromNow"; amount: number; unit: DateUnit }
  | { kind: "shifted"; amount: number; unit: DateUnit; base: DatePhrase };

export type PhraseToken = { text: string; offset: number };

export class DatePhraseError extends Error {
  readonly offset: number;

  constructor(offset: number) {
    super("unsupported date phrase");
    this.offset = offset;
  }
}

// Throws DatePhraseError at the first token that doesn't fit, or at `end` when
// the phrase stops early.
export function parseDatePhrase(tokens: PhraseToken[], end: number): DatePhrase {
  return new PhraseParser(tokens, end).parse();
}

const units: ReadonlyMap<string, DateUnit> = new Map(
  Object.entries({
    min: "minute",
    mins: "minute",
    minute: "minute",
    minutes: "minute",
    hour: "hour",
    hours: "hour",
    day: "day",
    days: "day",
    week: "week",
    weeks: "week",
    month: "month",
    months: "month",
    year: "year",
    years: "year",
  }),
);

const relativeDays: ReadonlyMap<string, number> = new Map(
  Object.entries({
    yesterday: -1,
    today: 0,
    tod: 0,
    tomorrow: 1,
    tom: 1,
  }),
);

const weekdays: ReadonlyMap<string, IsoWeekday> = new Map(
  Object.entries({
    mon: 1,
    monday: 1,
    tue: 2,
    tues: 2,
    tuesday: 2,
    wed: 3,
    wednesday: 3,
    thu: 4,
    thur: 4,
    thurs: 4,
    thursday: 4,
    fri: 5,
    friday: 5,
    sat: 6,
    saturday: 6,
    sun: 7,
    sunday: 7,
  }),
);

const months: ReadonlyMap<string, number> = new Map(
  Object.entries({
    jan: 1,
    january: 1,
    feb: 2,
    february: 2,
    mar: 3,
    march: 3,
    apr: 4,
    april: 4,
    may: 5,
    jun: 6,
    june: 6,
    jul: 7,
    july: 7,
    aug: 8,
    august: 8,
    sep: 9,
    sept: 9,
    september: 9,
    oct: 10,
    october: 10,
    nov: 11,
    november: 11,
    dec: 12,
    december: 12,
  }),
);

const maxHour = 23;
const maxMinute = 59;
const hoursPerMeridiem = 12;
const twoDigitYearBase = 2000;

// Larger counts are never meaningful, and date arithmetic on them can take
// seconds or throw, once per task.
const count = "(\\d{1,4})";
const countPattern = new RegExp(`^${count}$`);
const signedCountPattern = new RegExp(`^([+-])${count}$`);

// A phrase without a year may land in a leap year, so it is allowed February 29.
const leapYear = 2024;
const monthsInYear = 12;
const isValidDate = (year: number | undefined, month: number, day: number): boolean => {
  if (month < 1 || month > monthsInYear || day < 1) {
    return false;
  }
  const firstOfMonth = new CalendarDate(year ?? leapYear, month, 1);
  return day <= firstOfMonth.calendar.getDaysInMonth(firstOfMonth);
};

const lookup = <T>(table: ReadonlyMap<string, T>, key: string | undefined): T | undefined =>
  key === undefined ? undefined : table.get(key);

class PhraseParser {
  private readonly tokens: PhraseToken[];
  private readonly end: number;
  private index = 0;

  constructor(tokens: PhraseToken[], end: number) {
    this.tokens = tokens;
    this.end = end;
  }

  parse(): DatePhrase {
    const phrase = this.parsePhrase();
    if (this.index < this.tokens.length) {
      throw this.fail();
    }
    return phrase;
  }

  private parsePhrase(): DatePhrase {
    const token = this.peek();

    if (token === "in") {
      this.index++;
      const amount = this.parseCount();
      return { kind: "fromNow", amount, unit: this.parseUnit() };
    }

    const signed = token === undefined ? null : signedCountPattern.exec(token);
    if (signed !== null) {
      this.index++;
      const amount = Number(signed[2]) * (signed[1] === "-" ? -1 : 1);
      return { kind: "fromNow", amount, unit: this.parseUnit() };
    }

    if (token !== undefined && countPattern.test(token) && lookup(units, this.peek(1))) {
      const amount = this.parseCount();
      const unit = this.parseUnit();
      const direction = this.peek();
      if (direction === "after" || direction === "before") {
        this.index++;
        const sign = direction === "before" ? -1 : 1;
        return { kind: "shifted", amount: amount * sign, unit, base: this.parsePhrase() };
      }
      return { kind: "fromNow", amount, unit };
    }

    const anchor = this.parseAnchor();
    return { kind: "anchor", anchor, time: this.parseOptionalTime() };
  }

  private parseAnchor(): DateAnchor {
    const token = this.peek();

    const offset = lookup(relativeDays, token);
    if (offset !== undefined) {
      this.index++;
      return { kind: "relativeDay", offset };
    }

    const weekday = lookup(weekdays, token);
    if (weekday !== undefined) {
      this.index++;
      return { kind: "weekday", weekday };
    }

    if (token === "next" && this.peek(1) === "week") {
      this.index += 2;
      return { kind: "nextWeek" };
    }

    const month = lookup(months, token);
    if (month !== undefined) {
      this.index++;
      const dayIndex = this.index;
      const day = this.parseDayOfMonth();
      return this.monthDay(month, day, dayIndex);
    }

    const monthAfter = lookup(months, this.peek(1));
    if (token !== undefined && /^\d{1,2}(st|nd|rd|th)?$/.test(token) && monthAfter !== undefined) {
      const dayIndex = this.index;
      const day = this.parseDayOfMonth();
      this.index++;
      return this.monthDay(monthAfter, day, dayIndex);
    }

    const numeric =
      token === undefined ? null : /^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}|\d{2}))?$/.exec(token);
    if (numeric !== null) {
      const first = Number(numeric[1]);
      const second = Number(numeric[2]);
      const year = toFullYear(numeric[3]);
      // The user's format picks the order at evaluation; reject only what neither order allows.
      if (!isValidDate(year, second, first) && !isValidDate(year, first, second)) {
        throw this.fail();
      }
      this.index++;
      return { kind: "numeric", first, second, year };
    }

    throw this.fail();
  }

  private monthDay(month: number, day: number, dayIndex: number): DateAnchor {
    const year = this.parseOptionalYear();
    if (!isValidDate(year, month, day)) {
      throw new DatePhraseError(this.tokens[dayIndex].offset);
    }
    return { kind: "monthDay", month, day, year };
  }

  private parseDayOfMonth(): number {
    const match = /^(\d{1,2})(st|nd|rd|th)?$/.exec(this.peek() ?? "");
    if (match === null) {
      throw this.fail();
    }
    this.index++;
    return Number(match[1]);
  }

  private parseOptionalYear(): number | undefined {
    const token = this.peek();
    if (token === undefined || !/^[1-9]\d{3}$/.test(token)) {
      return undefined;
    }
    this.index++;
    return Number(token);
  }

  private parseOptionalTime(): TimeOfDay | undefined {
    if (this.peek() === "at") {
      this.index++;
      const time = this.parseTime(true);
      if (time === undefined) {
        throw this.fail();
      }
      return time;
    }
    return this.parseTime(false);
  }

  // Without a preceding "at", a bare number is too ambiguous to be a time.
  private parseTime(allowBareHour: boolean): TimeOfDay | undefined {
    const match = /^(\d{1,2})(?::(\d{2}))?(am|pm)?$/.exec(this.peek() ?? "");
    if (match === null) {
      return undefined;
    }

    const separateMeridiem = match[3] === undefined && /^(am|pm)$/.test(this.peek(1) ?? "");
    const meridiem = match[3] ?? (separateMeridiem ? this.peek(1) : undefined);
    if (meridiem === undefined && match[2] === undefined && !allowBareHour) {
      return undefined;
    }

    let hour = Number(match[1]);
    const minute = match[2] === undefined ? 0 : Number(match[2]);
    if (minute > maxMinute) {
      throw this.fail();
    }
    if (meridiem !== undefined) {
      if (hour < 1 || hour > hoursPerMeridiem) {
        throw this.fail();
      }
      hour = (hour % hoursPerMeridiem) + (meridiem === "pm" ? hoursPerMeridiem : 0);
    } else if (hour > maxHour) {
      throw this.fail();
    }

    this.index += separateMeridiem ? 2 : 1;
    return { hour, minute };
  }

  private parseCount(): number {
    const token = this.peek();
    if (token === undefined || !countPattern.test(token)) {
      throw this.fail();
    }
    this.index++;
    return Number(token);
  }

  private parseUnit(): DateUnit {
    const unit = lookup(units, this.peek());
    if (unit === undefined) {
      throw this.fail();
    }
    this.index++;
    return unit;
  }

  private peek(ahead = 0): string | undefined {
    return this.tokens[this.index + ahead]?.text;
  }

  private fail(): DatePhraseError {
    return new DatePhraseError(this.tokens[this.index]?.offset ?? this.end);
  }
}

function toFullYear(year: string | undefined): number | undefined {
  if (year === undefined) {
    return undefined;
  }
  return year.length === 2 ? twoDigitYearBase + Number(year) : Number(year);
}
