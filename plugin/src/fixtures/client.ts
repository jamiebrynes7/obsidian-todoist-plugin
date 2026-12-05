import { TodoistApiClient } from "@/api";
import { FixtureFetcher } from "@/fixtures/fetcher";
import { starterFixtureSet } from "@/fixtures/starterSet";
import { pinLocale } from "@/infra/locale";
import { pinClock } from "@/infra/time";

export const pinFixtureClock = (): void => {
  const { instant, timezone, locale } = starterFixtureSet.clock;
  pinClock({ instant, timezone });
  pinLocale(locale);
};

export const makeFixtureApiClient = (): TodoistApiClient => {
  return new TodoistApiClient("fixture-token", new FixtureFetcher(starterFixtureSet));
};
