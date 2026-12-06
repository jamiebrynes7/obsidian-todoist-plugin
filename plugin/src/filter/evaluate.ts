import type { ZonedDateTime } from "@internationalized/date";

import type { Project, ProjectId } from "@/api/domain/project";
import type { Section, SectionId } from "@/api/domain/section";
import type { SyncItem } from "@/api/domain/task";
import type { UserInfo } from "@/api/domain/user";
import type { RepositoryReader } from "@/data/repository";
import type { FilterAst, Term } from "@/filter/ast";
import { type DateResolver, makeDateResolver } from "@/filter/datePoint";
import { evaluateDateTerm } from "@/filter/dateTerms";
import { matchesName, type NamePattern } from "@/filter/namePattern";

export type EvaluationContext = {
  projects: RepositoryReader<ProjectId, Project>;
  sections: RepositoryReader<SectionId, Section>;
  // Date terms are evaluated in this instant's timezone: the machine's, via the
  // injectable clock, so filtering agrees with how dates are rendered.
  now: ZonedDateTime;
  user: UserInfo;
};

// The tasks that match, in their original order. Date phrases are resolved once
// for the whole batch, against one `now`, so a pass can't straddle midnight.
export function filterTasks(
  ast: FilterAst,
  tasks: Iterable<SyncItem>,
  ctx: EvaluationContext,
): SyncItem[] {
  const pass: Pass = { ctx, dates: makeDateResolver(ctx) };
  return [...tasks].filter((task) => matches(ast, task, pass));
}

type Pass = { ctx: EvaluationContext; dates: DateResolver };

function matches(ast: FilterAst, task: SyncItem, pass: Pass): boolean {
  switch (ast.kind) {
    case "or":
      return matches(ast.left, task, pass) || matches(ast.right, task, pass);
    case "and":
      return matches(ast.left, task, pass) && matches(ast.right, task, pass);
    case "not":
      return !matches(ast.operand, task, pass);
    case "term":
      return evaluateTerm(ast.term, task, pass);
    default: {
      const _: never = ast;
      throw new Error("unknown filter node");
    }
  }
}

function evaluateTerm(term: Term, task: SyncItem, { ctx, dates }: Pass): boolean {
  switch (term.kind) {
    case "priority":
      return task.priority === term.priority;
    case "project": {
      if (term.includeSubprojects) {
        return isInProjectTree(task.projectId, term.name, ctx);
      }
      const project = ctx.projects.byId(task.projectId);
      return project !== undefined && matchesName(term.name, project.name);
    }
    case "section": {
      if (task.sectionId === null) {
        return false;
      }
      const section = ctx.sections.byId(task.sectionId);
      return section !== undefined && matchesName(term.name, section.name);
    }
    case "label":
      return task.labels.some((label) => matchesName(term.name, label));
    case "noLabels":
      return task.labels.length === 0;
    case "search": {
      const content = task.content.toLowerCase();
      return term.words.every((word) => content.includes(word));
    }
    case "subtask":
      return task.parentId !== null;
    case "viewAll":
      return true;
    case "uncompletable":
      return task.content.startsWith("* ");
    case "dateCompare":
    case "dayWindow":
    case "overdue":
    case "noDate":
    case "noTime":
    case "recurring":
    case "noDeadline":
      return evaluateDateTerm(term, task, dates);
    default: {
      const _: never = term;
      throw new Error("unknown filter term");
    }
  }
}

function isInProjectTree(projectId: ProjectId, name: NamePattern, ctx: EvaluationContext): boolean {
  // Guards against a parent cycle in synced data looping forever.
  const visited = new Set<ProjectId>();
  let current = ctx.projects.byId(projectId);
  while (current !== undefined && !visited.has(current.id)) {
    if (matchesName(name, current.name)) {
      return true;
    }
    visited.add(current.id);
    current = current.parentId === null ? undefined : ctx.projects.byId(current.parentId);
  }
  return false;
}
