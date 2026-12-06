import type { Project, ProjectId } from "@/api/domain/project";
import type { Section, SectionId } from "@/api/domain/section";
import type { SyncItem } from "@/api/domain/task";
import type { RepositoryReader } from "@/data/repository";
import type { FilterAst, Term } from "@/filter/ast";
import { matchesName, type NamePattern } from "@/filter/namePattern";

export type EvaluationContext = {
  projects: RepositoryReader<ProjectId, Project>;
  sections: RepositoryReader<SectionId, Section>;
};

export function evaluate(ast: FilterAst, task: SyncItem, ctx: EvaluationContext): boolean {
  switch (ast.kind) {
    case "or":
      return evaluate(ast.left, task, ctx) || evaluate(ast.right, task, ctx);
    case "and":
      return evaluate(ast.left, task, ctx) && evaluate(ast.right, task, ctx);
    case "not":
      return !evaluate(ast.operand, task, ctx);
    case "term":
      return evaluateTerm(ast.term, task, ctx);
    default: {
      const _: never = ast;
      throw new Error("unknown filter node");
    }
  }
}

function evaluateTerm(term: Term, task: SyncItem, ctx: EvaluationContext): boolean {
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
