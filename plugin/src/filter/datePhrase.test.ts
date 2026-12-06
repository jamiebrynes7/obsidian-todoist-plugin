import { describe, expect, it } from "vitest";

import type { Term } from "@/filter/ast";
import { parseFilter } from "@/filter/parse";

const term = (text: string): Term => {
  const result = parseFilter(text);
  if ("error" in result) {
    throw new Error(`unexpected parse error for '${text}': ${result.error.message}`);
  }
  if (result.ast.kind !== "term") {
    throw new Error(`expected a term, got ${result.ast.kind}`);
  }
  return result.ast.term;
};

const phraseOf = (text: string) => {
  const parsed = term(text);
  if (parsed.kind !== "dateCompare") {
    throw new Error(`expected a date comparison, got ${parsed.kind}`);
  }
  return parsed.phrase;
};

describe("date term prefixes", () => {
  it.each([
    ["date: today", "date", "on"],
    ["date before: today", "date", "before"],
    ["date after: today", "date", "after"],
    ["due: today", "due", "on"],
    ["due before: today", "due", "before"],
    ["due after: today", "due", "after"],
    ["deadline: today", "deadline", "on"],
    ["deadline before: today", "deadline", "before"],
    ["deadline after: today", "deadline", "after"],
    ["created: today", "created", "on"],
    ["created before: today", "created", "before"],
    ["created after: today", "created", "after"],
    ["Date  Before:today", "date", "before"],
  ])("%s", (text, field, comparison) => {
    expect(term(text)).toMatchObject({ kind: "dateCompare", field, comparison });
  });

  it("treats a bare date phrase as date:", () => {
    expect(term("tomorrow")).toMatchObject({
      kind: "dateCompare",
      field: "date",
      comparison: "on",
    });
    expect(term("Jan 3")).toMatchObject({ kind: "dateCompare", field: "date", comparison: "on" });
  });

  it("parses feb 29 with a leap year", () => {
    expect(phraseOf("date: Feb 29 2028")).toMatchObject({
      anchor: { month: 2, day: 29, year: 2028 },
    });
    expect(phraseOf("date: 29/2/2028")).toMatchObject({ anchor: { kind: "numeric" } });
  });

  it("accepts the largest counts", () => {
    expect(phraseOf("date: +9999 days")).toEqual({ kind: "fromNow", amount: 9999, unit: "day" });
    expect(term("9999 days")).toEqual({ kind: "dayWindow", from: 0, to: 9998 });
  });

  it.each([
    ["3 days", 0, 2],
    ["next 3 days", 0, 2],
    ["1 day", 0, 0],
    ["-3 days", -2, 0],
  ])("%s is a day window", (text, from, to) => {
    expect(term(text)).toEqual({ kind: "dayWindow", from, to });
  });

  it.each([
    ["overdue", "overdue"],
    ["over due", "overdue"],
    ["OD", "overdue"],
    ["no date", "noDate"],
    ["no time", "noTime"],
    ["recurring", "recurring"],
    ["no deadline", "noDeadline"],
  ])("%s", (text, kind) => {
    expect(term(text)).toEqual({ kind });
  });
});

describe("date phrases", () => {
  it.each([
    ["date: today", { kind: "relativeDay", offset: 0 }],
    ["date: yesterday", { kind: "relativeDay", offset: -1 }],
    ["date: Thursday", { kind: "weekday", weekday: 4 }],
    ["date: thurs", { kind: "weekday", weekday: 4 }],
    ["date: next week", { kind: "nextWeek" }],
    ["date: Jan 3", { kind: "monthDay", month: 1, day: 3, year: undefined }],
    ["date: Oct 5th 2022", { kind: "monthDay", month: 10, day: 5, year: 2022 }],
    ["date: 5th october", { kind: "monthDay", month: 10, day: 5, year: undefined }],
    ["date: feb 29", { kind: "monthDay", month: 2, day: 29, year: undefined }],
    ["date: 10/5/2022", { kind: "numeric", first: 10, second: 5, year: 2022 }],
    ["date: 10/5/22", { kind: "numeric", first: 10, second: 5, year: 2022 }],
    ["date: 5/5", { kind: "numeric", first: 5, second: 5, year: undefined }],
    ["date: 13/1", { kind: "numeric", first: 13, second: 1, year: undefined }],
  ])("%s", (text, anchor) => {
    expect(phraseOf(text)).toEqual({ kind: "anchor", anchor, time: undefined });
  });

  it.each([
    ["date: today at 2pm", { hour: 14, minute: 0 }],
    ["date: today at 14", { hour: 14, minute: 0 }],
    ["date: today at 9:15", { hour: 9, minute: 15 }],
    ["date: today 5pm", { hour: 17, minute: 0 }],
    ["date: today 5 pm", { hour: 17, minute: 0 }],
    ["date: today 12am", { hour: 0, minute: 0 }],
    ["date: today 12pm", { hour: 12, minute: 0 }],
    ["date: Oct 5th 5:30pm", { hour: 17, minute: 30 }],
    ["date: 10/5/2022 17:00", { hour: 17, minute: 0 }],
  ])("%s has a time", (text, time) => {
    expect(phraseOf(text)).toMatchObject({ kind: "anchor", time });
  });

  it.each([
    ["date: +4 hours", 4, "hour"],
    ["date: -365 days", -365, "day"],
    ["date: in 1 minute", 1, "minute"],
    ["date: +30 mins", 30, "minute"],
    ["date: 3 days", 3, "day"],
    ["date: +2 weeks", 2, "week"],
    ["date: +1 month", 1, "month"],
    ["date: -1 year", -1, "year"],
  ])("%s is an offset from now", (text, amount, unit) => {
    expect(phraseOf(text)).toEqual({ kind: "fromNow", amount, unit });
  });

  it("parses offsets from another phrase", () => {
    expect(phraseOf("date before: 1 week after next week")).toEqual({
      kind: "shifted",
      amount: 1,
      unit: "week",
      base: { kind: "anchor", anchor: { kind: "nextWeek" }, time: undefined },
    });
    expect(phraseOf("date: 2 days before Jan 3")).toMatchObject({
      kind: "shifted",
      amount: -2,
      unit: "day",
    });
  });
});

describe("date phrase errors", () => {
  const unsupported = (phrase: string) => `unsupported date phrase '${phrase}'`;

  it.each([
    { text: "date:", message: "expected a date after 'date:'", position: 0 },
    { text: "p1 & due before:  ", message: "expected a date after 'due before:'", position: 5 },
    { text: "date: Jan 32", message: unsupported("Jan 32"), position: 10 },
    { text: "date: Feb 30", message: unsupported("Feb 30"), position: 10 },
    { text: "date: Jan", message: unsupported("Jan"), position: 9 },
    { text: "date: 13/13", message: unsupported("13/13"), position: 6 },
    { text: "date: today at", message: unsupported("today at"), position: 14 },
    { text: "date: today at 25", message: unsupported("today at 25"), position: 15 },
    { text: "date: today at 13pm", message: unsupported("today at 13pm"), position: 15 },
    { text: "date: today at 9:75", message: unsupported("today at 9:75"), position: 15 },
    { text: "date: +4 seconds", message: unsupported("+4 seconds"), position: 9 },
    { text: "date: in", message: unsupported("in"), position: 8 },
    { text: "date: today tomorrow", message: unsupported("today tomorrow"), position: 12 },
    { text: "date: 1 week after", message: unsupported("1 week after"), position: 18 },
    { text: "date: this week", message: unsupported("this week"), position: 6 },
    { text: "date: first day", message: unsupported("first day"), position: 6 },
    { text: "(p1 | date before: soon)", message: unsupported("soon"), position: 19 },
    { text: "date: Feb 29 2025", message: unsupported("Feb 29 2025"), position: 10 },
    { text: "date: 29 Feb 2025", message: unsupported("29 Feb 2025"), position: 6 },
    { text: "date: Jan 3 0000", message: unsupported("Jan 3 0000"), position: 12 },
    { text: "date: 31/4", message: unsupported("31/4"), position: 6 },
    { text: "date: 30/2/2024", message: unsupported("30/2/2024"), position: 6 },
    { text: "date: +10000 days", message: unsupported("+10000 days"), position: 6 },
    { text: "date: in 10000 minutes", message: unsupported("in 10000 minutes"), position: 9 },
    {
      text: "date: 10000 days after today",
      message: unsupported("10000 days after today"),
      position: 6,
    },
    { text: "10000 days", message: "unknown filter term '10000 days'", position: 0 },
    { text: "constructor", message: "unknown filter term 'constructor'", position: 0 },
    { text: "date: constructor", message: unsupported("constructor"), position: 6 },
    { text: "tody", message: "unknown filter term 'tody'", position: 0 },
    { text: "date\\: today", message: "unknown filter term 'date: today'", position: 0 },
    { text: "due: to\\morrow", message: "unknown filter term 'due: tomorrow'", position: 0 },
    { text: "search: a\\&b", message: "unknown filter term 'search: a&b'", position: 0 },
  ])("rejects '$text' at $position", ({ text, message, position }) => {
    expect(parseFilter(text)).toEqual({ error: { message, position } });
  });
});
