import { TodoistApiClient } from "@/api";
import { FixtureFetcher } from "@/fixtures/fetcher";
import { starterFixtureSet } from "@/fixtures/starterSet";

export const makeFixtureApiClient = (): TodoistApiClient => {
  return new TodoistApiClient("fixture-token", new FixtureFetcher(starterFixtureSet));
};
