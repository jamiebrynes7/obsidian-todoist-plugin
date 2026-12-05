import snakify from "snakify-ts";

import type { Task } from "@/api/domain/task";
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

export class FixtureFetcher implements WebFetcher {
  private readonly fixtures: FixtureSet;
  private readonly tasks: Task[];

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

    switch (route) {
      case "GET /tasks/filter":
        return this.filterTasks(url.searchParams.get("query"));
      case "GET /tasks":
        return ok(singlePage(this.tasks));
      case "POST /sync":
        return ok({
          syncToken: fixtureSyncToken,
          projects: this.fixtures.projects,
          sections: this.fixtures.sections,
          labels: this.fixtures.labels,
        });
      case "GET /user":
        return ok(this.fixtures.user);
      default:
        return error(StatusCodes.NotFound, `fixture api does not implement ${route}`);
    }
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

const singlePage = <T>(results: T[]) => ({ results, nextCursor: null });

const ok = (body: object): WebResponse => ({
  statusCode: StatusCodes.OK,
  body: JSON.stringify(snakify(body)),
});

const error = (statusCode: StatusCode, message: string): WebResponse => ({
  statusCode,
  body: message,
});
