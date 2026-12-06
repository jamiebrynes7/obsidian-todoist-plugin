import type { Collaborator } from "@/api/domain/collaborator";
import type { Project, ProjectId } from "@/api/domain/project";
import type { SyncItem } from "@/api/domain/task";
import type { UserId, UserInfo } from "@/api/domain/user";
import type { Workspace, WorkspaceId } from "@/api/domain/workspace";
import type { RepositoryReader } from "@/data/repository";
import type { AssigneeRef, Term } from "@/filter/ast";
import { matchesName, type NamePattern } from "@/filter/namePattern";
import { projectAncestry } from "@/filter/projectTree";

export type AccountTerm = Extract<
  Term,
  { kind: "assigned" | "shared" | "assignedTo" | "assignedBy" | "addedBy" | "workspace" }
>;

export type AccountContext = {
  user: Pick<UserInfo, "id">;
  projects: RepositoryReader<ProjectId, Project>;
  collaborators: RepositoryReader<UserId, Collaborator>;
  workspaces: RepositoryReader<WorkspaceId, Workspace>;
};

export type AccountResolver = {
  ctx: AccountContext;
  people(name: NamePattern): ReadonlySet<UserId>;
  workspaces(name: NamePattern): ReadonlySet<WorkspaceId>;
};

// Resolves each name pattern once per pass rather than once per task.
export function makeAccountResolver(ctx: AccountContext): AccountResolver {
  const people = new Map<NamePattern, ReadonlySet<UserId>>();
  const workspaces = new Map<NamePattern, ReadonlySet<WorkspaceId>>();
  return {
    ctx,
    people: (name) =>
      memo(people, name, () =>
        matchingIds(ctx.collaborators.iterActive(), name, (c) => c.fullName),
      ),
    workspaces: (name) =>
      memo(workspaces, name, () => matchingIds(ctx.workspaces.iterActive(), name, (w) => w.name)),
  };
}

export function evaluateAccountTerm(
  term: AccountTerm,
  task: SyncItem,
  resolver: AccountResolver,
): boolean {
  switch (term.kind) {
    case "assigned":
      return task.responsibleUid !== null;
    case "shared":
      return resolver.ctx.projects.byId(task.projectId)?.shared ?? false;
    case "assignedTo":
      return matchesPerson(task.responsibleUid, term.who, resolver);
    case "assignedBy":
      return matchesPerson(task.assignedByUid, term.who, resolver);
    case "addedBy":
      return matchesPerson(task.addedByUid, term.who, resolver);
    case "workspace": {
      const workspaceId = projectWorkspace(task.projectId, resolver.ctx.projects);
      return workspaceId !== null && resolver.workspaces(term.name).has(workspaceId);
    }
    default: {
      const _: never = term;
      throw new Error("unknown account term");
    }
  }
}

function matchesPerson(uid: UserId | null, who: AssigneeRef, resolver: AccountResolver): boolean {
  if (uid === null) {
    return false;
  }
  switch (who.kind) {
    case "me":
      return uid === resolver.ctx.user.id;
    case "others":
      return uid !== resolver.ctx.user.id;
    case "named":
      return resolver.people(who.name).has(uid);
    default: {
      const _: never = who;
      throw new Error("unknown person reference");
    }
  }
}

// The docs don't say whether sub-projects carry the workspace id, so it is
// inherited from the nearest ancestor that does in case they don't.
function projectWorkspace(
  projectId: ProjectId,
  projects: RepositoryReader<ProjectId, Project>,
): WorkspaceId | null {
  for (const project of projectAncestry(projectId, projects)) {
    if (project.workspaceId !== null) {
      return project.workspaceId;
    }
  }
  return null;
}

function matchingIds<T extends { id: Id }, Id>(
  items: Iterable<T>,
  name: NamePattern,
  nameOf: (item: T) => string,
): ReadonlySet<Id> {
  const ids = new Set<Id>();
  for (const item of items) {
    if (matchesName(name, nameOf(item))) {
      ids.add(item.id);
    }
  }
  return ids;
}

function memo<K, V>(cache: Map<K, V>, key: K, compute: () => V): V {
  const cached = cache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const value = compute();
  cache.set(key, value);
  return value;
}
