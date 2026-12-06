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
  | { kind: "noDeadline" };

// `due` is the task's date, or its deadline when it has no date.
export type DateField = "date" | "due" | "deadline" | "created";
export type DateComparison = "on" | "before" | "after";
