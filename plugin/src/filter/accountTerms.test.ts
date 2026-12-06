import { parseAbsolute } from "@internationalized/date";
import { describe, expect, it } from "vitest";

import type { Collaborator } from "@/api/domain/collaborator";
import type { Project, ProjectId } from "@/api/domain/project";
import type { SyncItem } from "@/api/domain/task";
import type { UserId } from "@/api/domain/user";
import type { Workspace, WorkspaceId } from "@/api/domain/workspace";
import { Repository } from "@/data/repository";
import { makeProject, makeSyncItem, makeUserInfo } from "@/factories/data";
import type { Term } from "@/filter/ast";
import { type EvaluationContext, filterTasks } from "@/filter/evaluate";
import { parseFilter } from "@/filter/parse";

const me = "user-me";
const ada = "user-ada";
const grace = "user-grace";

const collaborator = (id: string, fullName: string): Collaborator => ({
  id,
  fullName,
  email: `${id}@example.com`,
  isDeleted: false,
});

const workspace = (id: string, name: string): Workspace => ({ id, name, isDeleted: false });

const ctx = ((): EvaluationContext => {
  const projects = new Repository<ProjectId, Project>();
  projects.applyDiff([
    makeProject("personal", { name: "Personal" }),
    makeProject("team", { name: "Team", shared: true, workspaceId: "ws-acme" }),
    makeProject("team-child", { name: "Team child", parentId: "team" }),
    makeProject("other-ws", { name: "Other", workspaceId: "ws-other" }),
  ]);
  const collaborators = new Repository<UserId, Collaborator>();
  collaborators.applyDiff([
    collaborator(me, "Jamie Me"),
    collaborator(ada, "Ada Lovelace"),
    collaborator(grace, "Grace Hopper"),
    collaborator("user-obrien", "Pat O'Brien (Ops) & Co"),
  ]);
  const workspaces = new Repository<WorkspaceId, Workspace>();
  workspaces.applyDiff([workspace("ws-acme", "Acme Corp"), workspace("ws-other", "Other & Co")]);
  return {
    projects,
    sections: new Repository(),
    collaborators,
    workspaces,
    now: parseAbsolute("2026-12-06T12:00:00Z", "Europe/London"),
    user: makeUserInfo({ id: me }),
  };
})();

const matches = (filter: string, task: SyncItem): boolean => {
  const result = parseFilter(filter);
  if ("error" in result) {
    throw new Error(`unexpected parse error for '${filter}': ${result.error.message}`);
  }
  return filterTasks(result.ast, [task], ctx).length === 1;
};

const assignedTo = (responsibleUid: string | null, assignedByUid: string | null = me) =>
  makeSyncItem({ responsibleUid, assignedByUid });

describe("parsing", () => {
  const term = (text: string): Term => {
    const result = parseFilter(text);
    if ("error" in result || result.ast.kind !== "term") {
      throw new Error(`expected a term for '${text}'`);
    }
    return result.ast.term;
  };

  it.each([
    ["assigned to: me", "assignedTo", { kind: "me" }],
    ["Assigned To:  ME", "assignedTo", { kind: "me" }],
    ["assigned to: others", "assignedTo", { kind: "others" }],
    ["assigned by: me", "assignedBy", { kind: "me" }],
    ["added by: me", "addedBy", { kind: "me" }],
  ])("%s", (text, kind, who) => {
    expect(term(text)).toEqual({ kind, who });
  });

  it("only assigned to: accepts others; elsewhere it is a name", () => {
    expect(term("added by: others")).toMatchObject({ who: { kind: "named" } });
  });

  it("an escaped me is a name", () => {
    expect(term("added by: \\me")).toMatchObject({ who: { kind: "named" } });
  });

  it.each([
    { text: "assigned to:", message: "expected a name after 'assigned to:'", position: 0 },
    { text: "p1 & workspace:  ", message: "expected a name after 'workspace:'", position: 5 },
    { text: "assigned to", message: "unknown filter term 'assigned to'", position: 0 },
    { text: "assigned\\ to: me", message: "unknown filter term 'assigned to: me'", position: 0 },
  ])("rejects '$text'", ({ text, message, position }) => {
    expect(parseFilter(text)).toEqual({ error: { message, position } });
  });
});

describe("assigned", () => {
  it("matches tasks with a responsible user", () => {
    expect(matches("assigned", assignedTo(ada))).toBe(true);
    expect(matches("assigned", assignedTo(null))).toBe(false);
    expect(matches("!assigned", assignedTo(null))).toBe(true);
  });
});

describe("assigned to:", () => {
  it.each([
    ["assigned to: me", me, true],
    ["assigned to: me", ada, false],
    ["assigned to: me", null, false],
    ["assigned to: others", ada, true],
    ["assigned to: others", me, false],
    ["assigned to: others", null, false],
    ["assigned to: Ada Lovelace", ada, true],
    ["assigned to: ada lovelace", ada, true],
    ["assigned to: Ada Lovelace", grace, false],
    ["assigned to: g* hopper", grace, true],
    ["assigned to: *Lovelace", ada, true],
    ["assigned to: Ada", ada, false],
    ["assigned to: Nobody Here", ada, false],
    ["assigned to: Jamie Me", me, true],
  ])("%s with responsible %s is %s", (filter, uid, expected) => {
    expect(matches(filter, assignedTo(uid))).toBe(expected);
  });

  it("matches names containing escaped operator characters", () => {
    const task = assignedTo("user-obrien");
    expect(matches("assigned to: Pat O'Brien \\(Ops\\) \\& Co", task)).toBe(true);
    expect(matches("assigned to: Pat* & assigned", task)).toBe(true);
  });

  it("matches a responsible user who isn't a known collaborator only via me/others", () => {
    expect(matches("assigned to: others", assignedTo("user-stranger"))).toBe(true);
    expect(matches("assigned to: *", assignedTo("user-stranger"))).toBe(false);
  });
});

describe("assigned by:", () => {
  it("matches the assigner of an assigned task", () => {
    expect(matches("assigned by: me", assignedTo(ada, me))).toBe(true);
    expect(matches("assigned by: me", assignedTo(ada, grace))).toBe(false);
    expect(matches("assigned by: Grace Hopper", assignedTo(ada, grace))).toBe(true);
  });
});

describe("added by:", () => {
  it("matches the task's creator", () => {
    expect(matches("added by: me", makeSyncItem({ addedByUid: me }))).toBe(true);
    expect(matches("added by: me", makeSyncItem({ addedByUid: ada }))).toBe(false);
    expect(matches("added by: Ada*", makeSyncItem({ addedByUid: ada }))).toBe(true);
    expect(matches("added by: me", makeSyncItem({ addedByUid: null }))).toBe(false);
  });
});

describe("shared", () => {
  it("matches tasks in shared projects", () => {
    expect(matches("shared", makeSyncItem({ projectId: "team" }))).toBe(true);
    expect(matches("shared", makeSyncItem({ projectId: "personal" }))).toBe(false);
    expect(matches("shared", makeSyncItem({ projectId: "missing" }))).toBe(false);
    expect(
      matches("shared & !assigned", makeSyncItem({ projectId: "team", responsibleUid: null })),
    ).toBe(true);
  });
});

describe("workspace:", () => {
  it.each([
    ["workspace: Acme Corp", "team", true],
    ["workspace: acme*", "team", true],
    ["workspace: Acme Corp", "team-child", true],
    ["workspace: Acme Corp", "other-ws", false],
    ["workspace: Acme Corp", "personal", false],
    ["workspace: Other \\& Co", "other-ws", true],
    ["workspace: Nowhere", "team", false],
    ["workspace: *", "personal", false],
    ["workspace: Acme Corp", "missing", false],
  ])("%s in project %s is %s", (filter, projectId, expected) => {
    expect(matches(filter, makeSyncItem({ projectId }))).toBe(expected);
  });
});
