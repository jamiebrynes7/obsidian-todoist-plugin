import { TodoistApiClient } from "@/api";
import { ObsidianFetcher } from "@/api/fetcher";
import { makeFixtureApiClient } from "@/fixtures/client";
import { fixtureModeEnabled } from "@/fixtures/mode";

export const makeApiClient = (token: string): TodoistApiClient => {
  if (fixtureModeEnabled) {
    return makeFixtureApiClient();
  }

  return new TodoistApiClient(token, new ObsidianFetcher());
};
