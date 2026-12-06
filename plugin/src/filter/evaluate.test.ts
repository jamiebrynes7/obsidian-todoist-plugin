import { parseAbsolute } from "@internationalized/date";
import { describe, expect, it } from "vitest";

import type { Project, ProjectId } from "@/api/domain/project";
import type { Section, SectionId } from "@/api/domain/section";
import { Priorities, type SyncItem } from "@/api/domain/task";
import { Repository } from "@/data/repository";
import { makeProject, makeSection, makeSyncItem, makeUserInfo } from "@/factories/data";
import { type EvaluationContext, filterTasks } from "@/filter/evaluate";
import { parseFilter } from "@/filter/parse";

const makeContext = (projects: Project[], sections: Section[]): EvaluationContext => {
  const projectRepo = new Repository<ProjectId, Project>();
  projectRepo.applyDiff(projects);
  const sectionRepo = new Repository<SectionId, Section>();
  sectionRepo.applyDiff(sections);
  return {
    projects: projectRepo,
    sections: sectionRepo,
    collaborators: new Repository(),
    workspaces: new Repository(),
    now: parseAbsolute("2026-12-06T12:00:00Z", "Europe/London"),
    user: makeUserInfo(),
  };
};

const ctx = makeContext(
  [
    makeProject("work", { name: "Work" }),
    makeProject("clients", { name: "Clients", parentId: "work" }),
    makeProject("acme", { name: "Acme", parentId: "clients" }),
    makeProject("home", { name: "Home" }),
  ],
  [
    makeSection("meetings-work", { name: "Meetings", projectId: "work" }),
    makeSection("meetings-home", { name: "Meetings", projectId: "home" }),
    makeSection("chores", { name: "Chores", projectId: "home" }),
  ],
);

const matches = (filter: string, task: SyncItem, context: EvaluationContext = ctx): boolean => {
  const result = parseFilter(filter);
  if ("error" in result) {
    throw new Error(`unexpected parse error: ${result.error.message}`);
  }
  return filterTasks(result.ast, [task], context).length === 1;
};

describe("filterTasks", () => {
  it("returns the matching tasks in their original order", () => {
    const tasks = [
      makeSyncItem({ id: "a", priority: Priorities.P1 }),
      makeSyncItem({ id: "b", priority: Priorities.P2 }),
      makeSyncItem({ id: "c", priority: Priorities.P1 }),
    ];
    const result = parseFilter("p1");
    if ("error" in result) {
      throw new Error(result.error.message);
    }
    expect(filterTasks(result.ast, tasks, ctx).map((task) => task.id)).toEqual(["a", "c"]);
    expect(filterTasks(result.ast, [], ctx)).toEqual([]);
  });
});

describe("evaluate operators", () => {
  const task = makeSyncItem({ priority: Priorities.P1, projectId: "work" });

  it.each([
    ["p1 & #Work", true],
    ["p1 & #Home", false],
    ["p2 | #Work", true],
    ["p2 | #Home", false],
    ["!p2", true],
    ["!p1", false],
    ["p2 | p3 & #Work", false],
    ["(p1 | p3) & #Work", true],
    ["p1 | p3 & #Home", true],
    ["(p1 | p3) & #Home", false],
  ])("%s is %s", (filter, expected) => {
    expect(matches(filter, task)).toBe(expected);
  });
});

describe("evaluate terms", () => {
  it.each([
    ["p1", Priorities.P1],
    ["p2", Priorities.P2],
    ["p3", Priorities.P3],
    ["p4", Priorities.P4],
    ["no priority", Priorities.P4],
  ])("%s matches only its priority", (filter, priority) => {
    for (const other of Object.values(Priorities)) {
      expect(matches(filter, makeSyncItem({ priority: other }))).toBe(other === priority);
    }
  });

  describe("projects", () => {
    it("# matches the project only", () => {
      expect(matches("#Work", makeSyncItem({ projectId: "work" }))).toBe(true);
      expect(matches("#Work", makeSyncItem({ projectId: "clients" }))).toBe(false);
    });

    it("## matches the project and all its descendants", () => {
      expect(matches("##Work", makeSyncItem({ projectId: "work" }))).toBe(true);
      expect(matches("##Work", makeSyncItem({ projectId: "acme" }))).toBe(true);
      expect(matches("##Clients", makeSyncItem({ projectId: "acme" }))).toBe(true);
      expect(matches("##Clients", makeSyncItem({ projectId: "work" }))).toBe(false);
      expect(matches("##Work", makeSyncItem({ projectId: "home" }))).toBe(false);
    });

    it("supports wildcards", () => {
      expect(matches("#*o*", makeSyncItem({ projectId: "home" }))).toBe(true);
      expect(matches("#A*", makeSyncItem({ projectId: "acme" }))).toBe(true);
    });

    it("does not match a task in an unknown project", () => {
      expect(matches("#*", makeSyncItem({ projectId: "missing" }))).toBe(false);
      expect(matches("##*", makeSyncItem({ projectId: "missing" }))).toBe(false);
    });

    it("terminates on a parent cycle", () => {
      const cyclic = makeContext(
        [
          makeProject("a", { name: "A", parentId: "b" }),
          makeProject("b", { name: "B", parentId: "a" }),
        ],
        [],
      );
      expect(matches("##Other", makeSyncItem({ projectId: "a" }), cyclic)).toBe(false);
      expect(matches("##B", makeSyncItem({ projectId: "a" }), cyclic)).toBe(true);
    });
  });

  describe("sections", () => {
    it("/ matches sections by name across projects", () => {
      expect(matches("/Meetings", makeSyncItem({ sectionId: "meetings-work" }))).toBe(true);
      expect(matches("/Meetings", makeSyncItem({ sectionId: "meetings-home" }))).toBe(true);
      expect(matches("/Meetings", makeSyncItem({ sectionId: "chores" }))).toBe(false);
      expect(matches("/Meetings", makeSyncItem({ sectionId: null }))).toBe(false);
    });

    it("combines with a project", () => {
      const task = makeSyncItem({ projectId: "home", sectionId: "meetings-home" });
      expect(matches("#Work & /Meetings", task)).toBe(false);
      expect(matches("#Home & /Meetings", task)).toBe(true);
    });

    it("!/* matches tasks outside any section", () => {
      expect(matches("!/*", makeSyncItem({ sectionId: null }))).toBe(true);
      expect(matches("!/*", makeSyncItem({ sectionId: "chores" }))).toBe(false);
    });

    it("does not match an unknown section", () => {
      expect(matches("/*", makeSyncItem({ sectionId: "missing" }))).toBe(false);
      // Until the section syncs, the task is treated as having none.
      expect(matches("!/*", makeSyncItem({ sectionId: "missing" }))).toBe(true);
    });
  });

  describe("labels", () => {
    const task = makeSyncItem({ labels: ["homework", "Urgent"] });

    it.each([
      ["@homework", true],
      ["%homework", true],
      ["@urgent", true],
      ["@home", false],
      ["%home*", true],
      ["@*work", true],
      ["!%home*", false],
    ])("%s is %s", (filter, expected) => {
      expect(matches(filter, task)).toBe(expected);
    });

    it("no labels matches only unlabelled tasks", () => {
      expect(matches("no labels", task)).toBe(false);
      expect(matches("no labels", makeSyncItem({ labels: [] }))).toBe(true);
    });
  });

  describe("search", () => {
    const task = makeSyncItem({ content: "Send the quarterly Email to Bob" });

    it.each([
      ["search: email", true],
      ["search: Email send", true],
      ["search: quarter", true],
      ["search: email alice", false],
    ])("%s is %s", (filter, expected) => {
      expect(matches(filter, task)).toBe(expected);
    });
  });

  it("subtask matches tasks with a parent", () => {
    expect(matches("subtask", makeSyncItem({ parentId: "parent" }))).toBe(true);
    expect(matches("subtask", makeSyncItem({ parentId: null }))).toBe(false);
    expect(matches("!subtask", makeSyncItem({ parentId: null }))).toBe(true);
  });

  it("view all matches every task", () => {
    expect(matches("view all", makeSyncItem())).toBe(true);
  });

  it("uncompletable matches tasks whose content starts with '* '", () => {
    expect(matches("uncompletable", makeSyncItem({ content: "* Heading" }))).toBe(true);
    expect(matches("uncompletable", makeSyncItem({ content: "*bold* text" }))).toBe(false);
    expect(matches("uncompletable", makeSyncItem({ content: "Normal" }))).toBe(false);
  });
});
