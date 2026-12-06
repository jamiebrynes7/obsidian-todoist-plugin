import camelize from "camelize-ts";
import snakify from "snakify-ts";
import { z } from "zod";

import type { syncResponseSchema } from "@/api/domain/sync";
import { createTaskParamsSchema, type SyncItem, type Task, type TaskId } from "@/api/domain/task";
import {
  type RequestParams,
  type StatusCode,
  StatusCodes,
  type WebFetcher,
  type WebResponse,
} from "@/api/fetcher";
import type { FixtureSet } from "@/fixtures/fixtureSet";

const apiPathPrefix = "/api/v1";
const fixtureSyncToken = "fixture-sync-token";
const closeTaskPath = /^\/tasks\/([^/]+)\/close$/;

const createTaskBodySchema = createTaskParamsSchema.extend({ content: z.string() });

export class FixtureFetcher implements WebFetcher {
  private readonly fixtures: FixtureSet;
  private tasks: Task[];
  private readonly closedTasks: Task[] = [];
  private createdTaskCount = 0;

  constructor(fixtures: FixtureSet) {
    assertFiltersResolve(fixtures);
    this.fixtures = fixtures;
    this.tasks = [...fixtures.tasks];
  }

  public fetch(params: RequestParams): Promise<WebResponse> {
    return Promise.resolve(this.respond(params));
  }

  private respond(params: RequestParams): WebResponse {
    const url = new URL(params.url);
    const path = url.pathname.startsWith(apiPathPrefix)
      ? url.pathname.slice(apiPathPrefix.length)
      : url.pathname;
    const route = `${params.method} ${path}`;

    const closeMatch = params.method === "POST" ? closeTaskPath.exec(path) : null;
    if (closeMatch !== null) {
      return this.closeTask(decodeURIComponent(closeMatch[1]));
    }

    switch (route) {
      case "GET /tasks/filter":
        return this.filterTasks(url.searchParams.get("query"));
      case "GET /tasks":
        return ok(singlePage(this.tasks));
      case "POST /sync":
        return ok(this.sync());
      case "GET /user":
        return ok(this.fixtures.user);
      case "POST /tasks":
        return this.createTask(params.body);
      default:
        return error(StatusCodes.NotFound, `fixture api does not implement ${route}`);
    }
  }

  // Every sync is a full one, except that closed tasks are reported as checked so clients holding
  // an earlier response drop them.
  // The wire shape: it is serialized and then parsed by the client, like a real response.
  private sync(): z.input<typeof syncResponseSchema> {
    const toItem = (task: Task, checked: boolean): SyncItem => ({
      ...task,
      userId: this.fixtures.user.id,
      addedByUid: this.fixtures.user.id,
      assignedByUid: null,
      responsibleUid: null,
      checked,
      isDeleted: false,
    });

    return {
      syncToken: fixtureSyncToken,
      items: [
        ...this.tasks.map((task) => toItem(task, false)),
        ...this.closedTasks.map((task) => toItem(task, true)),
      ],
      projects: this.fixtures.projects,
      sections: this.fixtures.sections,
      labels: this.fixtures.labels,
      collaborators: this.fixtures.collaborators,
      workspaces: this.fixtures.workspaces,
      user: { ...this.fixtures.user, tzInfo: { timezone: this.fixtures.clock.timezone } },
    };
  }

  private filterTasks(query: string | null): WebResponse {
    if (query === null) {
      return error(StatusCodes.BadRequest, "filter request is missing the query parameter");
    }

    const ids = this.fixtures.filters[query];
    if (ids === undefined) {
      return error(StatusCodes.BadRequest, `fixture set has no filter "${query}"`);
    }

    const results = ids.flatMap((id) => this.tasks.filter((task) => task.id === id));
    return ok(singlePage(results));
  }

  // Todoist completes a task's subtasks along with it.
  private closeTask(id: TaskId): WebResponse {
    if (!this.tasks.some((task) => task.id === id)) {
      return error(StatusCodes.NotFound, `fixture set has no open task "${id}"`);
    }

    const closed = new Set([id]);
    let previousSize = 0;
    while (closed.size !== previousSize) {
      previousSize = closed.size;
      for (const task of this.tasks) {
        if (task.parentId !== null && closed.has(task.parentId)) {
          closed.add(task.id);
        }
      }
    }

    this.closedTasks.push(...this.tasks.filter((task) => closed.has(task.id)));
    this.tasks = this.tasks.filter((task) => !closed.has(task.id));
    return { statusCode: StatusCodes.NoContent, body: "" };
  }

  // Created tasks join no filter: filters are hand-mapped, so only unfiltered requests see them.
  private createTask(body: string | undefined): WebResponse {
    const parsed = createTaskBodySchema.safeParse(camelize(JSON.parse(body ?? "{}")));
    if (!parsed.success) {
      return error(StatusCodes.BadRequest, `invalid create task request: ${parsed.error.message}`);
    }

    const params = parsed.data;
    this.createdTaskCount += 1;
    const task: Task = {
      id: `created-${this.createdTaskCount}`,
      addedAt: this.fixtures.clock.instant,
      content: params.content,
      description: params.description ?? "",
      projectId: params.projectId,
      sectionId: params.sectionId ?? null,
      parentId: null,
      labels: params.labels ?? [],
      priority: params.priority,
      due: createdDue(params.dueDate, params.dueDatetime),
      duration: null,
      deadline: params.deadlineDate === undefined ? null : { date: params.deadlineDate },
      childOrder: this.tasks.length,
    };

    this.tasks.push(task);
    return ok(task);
  }
}

const assertFiltersResolve = (fixtures: FixtureSet): void => {
  const taskIds = new Set(fixtures.tasks.map((task) => task.id));
  for (const [filter, ids] of Object.entries(fixtures.filters)) {
    const missing = ids.filter((id) => !taskIds.has(id));
    if (missing.length > 0) {
      throw new Error(`fixture filter "${filter}" references unknown tasks: ${missing.join(", ")}`);
    }
  }
};

const createdDue = (date: string | undefined, datetime: string | undefined): Task["due"] => {
  const value = datetime ?? date;
  return value === undefined ? null : { isRecurring: false, date: value };
};

const singlePage = <T>(results: T[]) => ({ results, nextCursor: null });

const ok = (body: object): WebResponse => ({
  statusCode: StatusCodes.OK,
  body: JSON.stringify(snakify(body)),
});

const error = (statusCode: StatusCode, message: string): WebResponse => ({
  statusCode,
  body: message,
});
