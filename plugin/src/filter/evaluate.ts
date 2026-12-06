import type { ZonedDateTime } from "@internationalized/date";

import type { Collaborator } from "@/api/domain/collaborator";
import type { Project, ProjectId } from "@/api/domain/project";
import type { Section, SectionId } from "@/api/domain/section";
import type { SyncItem } from "@/api/domain/task";
import type { UserId, UserInfo } from "@/api/domain/user";
import type { Workspace, WorkspaceId } from "@/api/domain/workspace";
import type { RepositoryReader } from "@/data/repository";
import {
  type AccountResolver,
  evaluateAccountTerm,
  makeAccountResolver,
} from "@/filter/accountTerms";
import type { FilterAst, Term } from "@/filter/ast";
import { type DateResolver, makeDateResolver } from "@/filter/datePoint";
import { evaluateDateTerm } from "@/filter/dateTerms";
import { matchesName } from "@/filter/namePattern";
import { projectAncestry } from "@/filter/projectTree";

export type EvaluationContext = {
  projects: RepositoryReader<ProjectId, Project>;
  sections: RepositoryReader<SectionId, Section>;
  collaborators: RepositoryReader<UserId, Collaborator>;
  workspaces: RepositoryReader<WorkspaceId, Workspace>;
  // Date terms are evaluated in this instant's timezone: the machine's, via the
  // injectable clock, so filtering agrees with how dates are rendered.
  now: ZonedDateTime;
  user: UserInfo;
};

// The tasks that match, in their original order. Date phrases and names are
// resolved once for the whole batch, and against one `now`, so a pass can't
// straddle midnight.
export function filterTasks(
  ast: FilterAst,
  tasks: Iterable<SyncItem>,
  ctx: EvaluationContext,
): SyncItem[] {
  const pass: Pass = {
    ctx,
    dates: makeDateResolver(ctx),
    account: makeAccountResolver(ctx),
  };
  return [...tasks].filter((task) => matches(ast, task, pass));
}

type Pass = { ctx: EvaluationContext; dates: DateResolver; account: AccountResolver };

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

function evaluateTerm(term: Term, task: SyncItem, { ctx, dates, account }: Pass): boolean {
  switch (term.kind) {
    case "priority":
      return task.priority === term.priority;
    case "project": {
      if (term.includeSubprojects) {
        for (const project of projectAncestry(task.projectId, ctx.projects)) {
          if (matchesName(term.name, project.name)) {
            return true;
          }
        }
        return false;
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
    case "assigned":
    case "shared":
    case "assignedTo":
    case "assignedBy":
    case "addedBy":
    case "workspace":
      return evaluateAccountTerm(term, task, account);
    default: {
      const _: never = term;
      throw new Error("unknown filter term");
    }
  }
}
