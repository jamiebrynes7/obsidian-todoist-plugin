import type { SyncItem } from "@/api/domain/task";
import type { DateField, Term } from "@/filter/ast";
import {
  comparePoints,
  type DatePoint,
  type DateResolver,
  dayOf,
  parseInstant,
  parseTaskDate,
  today,
} from "@/filter/datePoint";

export type DateTerm = Extract<
  Term,
  {
    kind:
      | "dateCompare"
      | "dayWindow"
      | "overdue"
      | "noDate"
      | "noTime"
      | "recurring"
      | "noDeadline";
  }
>;

export function evaluateDateTerm(term: DateTerm, task: SyncItem, dates: DateResolver): boolean {
  const timezone = dates.now.timeZone;
  switch (term.kind) {
    case "dateCompare": {
      const value = fieldValue(task, term.field, timezone);
      const target = dates.resolve(term.phrase);
      if (value === undefined || target === undefined) {
        return false;
      }
      const order = comparePoints(value, target, timezone);
      switch (term.comparison) {
        case "on":
          return order === 0;
        case "before":
          return order < 0;
        case "after":
          return order > 0;
        default: {
          const _: never = term.comparison;
          throw new Error("unknown date comparison");
        }
      }
    }
    case "dayWindow": {
      const value = fieldValue(task, "date", timezone);
      if (value === undefined) {
        return false;
      }
      const day = dayOf(value);
      const current = today(dates);
      return (
        day.compare(current.add({ days: term.from })) >= 0 &&
        day.compare(current.add({ days: term.to })) <= 0
      );
    }
    case "overdue": {
      const value = fieldValue(task, "date", timezone);
      if (value === undefined) {
        return false;
      }
      return value.kind === "day"
        ? value.date.compare(today(dates)) < 0
        : value.at.compare(dates.now) < 0;
    }
    case "noDate":
      return task.due === null;
    case "noTime":
      return task.due !== null && parseTaskDate(task.due.date, timezone)?.kind === "day";
    case "recurring":
      return task.due?.isRecurring ?? false;
    case "noDeadline":
      return task.deadline === null;
    default: {
      const _: never = term;
      throw new Error("unknown date term");
    }
  }
}

function fieldValue(task: SyncItem, field: DateField, timezone: string): DatePoint | undefined {
  switch (field) {
    case "date":
      return task.due === null ? undefined : parseTaskDate(task.due.date, timezone);
    case "deadline":
      return task.deadline === null ? undefined : parseTaskDate(task.deadline.date, timezone);
    case "due":
      return fieldValue(task, task.due === null ? "deadline" : "date", timezone);
    case "created":
      return parseInstant(task.addedAt, timezone);
    default: {
      const _: never = field;
      throw new Error("unknown date field");
    }
  }
}
