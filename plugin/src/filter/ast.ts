import type { Priority } from "@/api/domain/task";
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
  | { kind: "uncompletable" };
