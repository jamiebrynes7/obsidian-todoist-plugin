import type { Priority } from "@/api/domain/task";
import type { DatePhrase } from "@/filter/datePhrase";
import type { NamePattern } from "@/filter/namePattern";

export type FilterAst =
  | { kind: "or"; left: FilterAst; right: FilterAst }
  | { kind: "and"; left: FilterAst; right: FilterAst }
  | { kind: "not"; operand: FilterAst }
  | { kind: "term"; term: Term };

export type Term =
  | { kind: "priority"; priority: Priority }
  | { kind: "project"; name: NamePattern; includeSubprojects: boolean }
  | { kind: "section"; name: NamePattern }
  | { kind: "label"; name: NamePattern }
  | { kind: "noLabels" }
  | { kind: "search"; words: string[] }
  | { kind: "subtask" }
  | { kind: "viewAll" }
  | { kind: "uncompletable" }
  | { kind: "dateCompare"; field: DateField; comparison: DateComparison; phrase: DatePhrase }
  // Calendar days relative to today, both ends inclusive, matched on the task's date.
  | { kind: "dayWindow"; from: number; to: number }
  | { kind: "overdue" }
  | { kind: "noDate" }
  | { kind: "noTime" }
  | { kind: "recurring" }
  | { kind: "noDeadline" }
  | { kind: "assigned" }
  | { kind: "shared" }
  | { kind: "assignedTo"; who: AssigneeRef }
  | { kind: "assignedBy"; who: PersonRef }
  | { kind: "addedBy"; who: PersonRef }
  | { kind: "workspace"; name: NamePattern };

export type PersonRef = { kind: "me" } | { kind: "named"; name: NamePattern };
// `others`: assigned to anyone but the current user.
export type AssigneeRef = PersonRef | { kind: "others" };

// `due` is the task's date, or its deadline when it has no date.
export type DateField = "date" | "due" | "deadline" | "created";
export type DateComparison = "on" | "before" | "after";
