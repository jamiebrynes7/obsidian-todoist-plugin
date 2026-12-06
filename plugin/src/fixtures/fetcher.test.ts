import { describe, expect, it } from "vitest";

import { Priorities, type Task } from "@/api/domain/task";
import { TodoistApiClient, TodoistApiError } from "@/api/index";
import { FixtureFetcher } from "@/fixtures/fetcher";
import type { FixtureSet } from "@/fixtures/fixtureSet";

const makeTask = (id: string, overrides: Partial<Task> = {}): Task => ({
  id,
  addedAt: "2026-01-01T00:00:00Z",
  content: `Task ${id}`,
  description: "",
  projectId: "project-a",
  sectionId: null,
  parentId: null,
  labels: [],
  priority: Priorities.P4,
  due: null,
  duration: null,
  deadline: null,
  childOrder: 0,
  ...overrides,
});

const makeFixtures = (overrides: Partial<FixtureSet> = {}): FixtureSet => ({
  clock: { instant: "2026-03-04T09:30:00Z", timezone: "Europe/London", locale: "en-GB" },
  user: { id: "user-1", isPremium: true },
  collaborators: [{ id: "user-2", fullName: "Ada", email: "ada@example.com", isDeleted: false }],
  workspaces: [],
  projects: [
    {
      id: "project-a",
      parentId: null,
      name: "Project A",
      childOrder: 0,
      inboxProject: false,
      color: "red",
      isDeleted: false,
      isArchived: false,
      shared: false,
      workspaceId: null,
    },
  ],
  sections: [
    {
      id: "section-a",
      projectId: "project-a",
      name: "Section A",
      sectionOrder: 0,
      isDeleted: false,
      isArchived: false,
    },
  ],
  labels: [{ id: "label-a", name: "errand", color: "blue", isDeleted: false }],
  tasks: [
    makeTask("1", { labels: ["errand"], due: { isRecurring: false, date: "2026-03-04" } }),
    makeTask("2", { sectionId: "section-a", priority: Priorities.P1 }),
    makeTask("3", { parentId: "1" }),
  ],
  filters: { today: ["1"], "#Project A": ["3", "1", "2"] },
  ...overrides,
});

const makeClient = (fixtures: FixtureSet = makeFixtures()) =>
  new TodoistApiClient("unused", new FixtureFetcher(fixtures));

describe("FixtureFetcher", () => {
  it("returns the tasks mapped to a filter, in map order", async () => {
    const tasks = await makeClient().getTasks("#Project A");

    expect(tasks.map((task) => task.id)).toEqual(["3", "1", "2"]);
  });

  it("round-trips task fields through the client's parsing", async () => {
    const fixtures = makeFixtures();

    const tasks = await makeClient(fixtures).getTasks("today");

    expect(tasks).toEqual([fixtures.tasks[0]]);
  });

  it("rejects a filter missing from the fixture set with a 400 naming it", async () => {
    const request = makeClient().getTasks("overdue");

    await expect(request).rejects.toBeInstanceOf(TodoistApiError);
    await expect(request).rejects.toMatchObject({ statusCode: 400 });
    await expect(request).rejects.toThrow('fixture set has no filter "overdue"');
  });

  it("returns every task when no filter is given", async () => {
    const tasks = await makeClient().getTasks();

    expect(tasks.map((task) => task.id)).toEqual(["1", "2", "3"]);
  });

  it("returns all metadata on every sync", async () => {
    const fixtures = makeFixtures();
    const client = makeClient(fixtures);

    const first = await client.sync("*");
    const second = await client.sync(first.syncToken);

    for (const response of [first, second]) {
      expect(response.projects).toEqual(fixtures.projects);
      expect(response.sections).toEqual(fixtures.sections);
      expect(response.labels).toEqual(fixtures.labels);
      expect(response.collaborators).toEqual(fixtures.collaborators);
      expect(response.items.map((item) => item.id)).toEqual(["1", "2", "3"]);
    }
  });

  it("serves the fixture user from sync, in the clock's timezone", async () => {
    const { user } = await makeClient().sync("*");

    expect(user).toEqual({
      id: "user-1",
      isPremium: true,
      tzInfo: { timezone: "Europe/London" },
      nextWeek: 1,
      dateFormat: "dmy",
    });
  });

  it("reports a closed task and its subtasks as checked on later syncs", async () => {
    const client = makeClient();

    await client.closeTask("1");
    const { items } = await client.sync("*");

    const checked = items.filter((item) => item.checked).map((item) => item.id);
    const open = items.filter((item) => !item.checked).map((item) => item.id);
    expect(checked.sort()).toEqual(["1", "3"]);
    expect(open).toEqual(["2"]);
  });

  it("accepts any token on the token check", async () => {
    await expect(makeClient().checkToken()).resolves.toBeUndefined();
  });

  it("rejects unimplemented endpoints with a 404 naming the route", async () => {
    const fetcher = new FixtureFetcher(makeFixtures());

    const response = await fetcher.fetch({
      url: "https://api.todoist.com/api/v1/projects",
      method: "GET",
      headers: {},
    });

    expect(response.statusCode).toBe(404);
    expect(response.body).toContain("GET /projects");
  });

  it("omits a closed task and its subtasks from later results", async () => {
    const client = makeClient();

    await client.closeTask("1");

    expect((await client.getTasks("#Project A")).map((task) => task.id)).toEqual(["2"]);
    expect((await client.getTasks()).map((task) => task.id)).toEqual(["2"]);
  });

  it("rejects closing a task that is not open with a 404", async () => {
    const client = makeClient();
    await client.closeTask("2");

    const request = client.closeTask("2");

    await expect(request).rejects.toMatchObject({ statusCode: 404 });
  });

  it("restores closed tasks in a fresh fetcher", async () => {
    const fixtures = makeFixtures();
    await makeClient(fixtures).closeTask("1");

    const tasks = await makeClient(fixtures).getTasks("today");

    expect(tasks.map((task) => task.id)).toEqual(["1"]);
  });

  it("returns a created task without adding it to any filter", async () => {
    const client = makeClient();

    const created = await client.createTask("Buy milk", {
      priority: Priorities.P2,
      projectId: "project-a",
      labels: ["errand"],
      dueDate: "2026-03-05",
      deadlineDate: "2026-03-06",
    });

    expect(created).toMatchObject({
      content: "Buy milk",
      priority: Priorities.P2,
      projectId: "project-a",
      labels: ["errand"],
      due: { isRecurring: false, date: "2026-03-05" },
      deadline: { date: "2026-03-06" },
    });
    expect((await client.getTasks("#Project A")).map((task) => task.id)).toEqual(["3", "1", "2"]);
    expect((await client.getTasks()).map((task) => task.id)).toContain(created.id);
  });

  it("refuses a fixture set whose filters reference unknown tasks", () => {
    const fixtures = makeFixtures({ filters: { today: ["1", "missing"] } });

    expect(() => new FixtureFetcher(fixtures)).toThrow(
      'fixture filter "today" references unknown tasks: missing',
    );
  });
});
