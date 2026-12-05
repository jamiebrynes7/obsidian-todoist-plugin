import {
  type CalendarDate,
  getLocalTimeZone,
  parseAbsolute,
  now as realNow,
  toCalendarDate,
  type ZonedDateTime,
} from "@internationalized/date";

export type PinnedClock = {
  // ISO-8601 instant.
  instant: string;
  // IANA timezone.
  timezone: string;
};

let pinned: PinnedClock | undefined;

export const pinClock = (clock: PinnedClock | undefined): void => {
  pinned = clock;
};

export const timezone = (): string => {
  return pinned?.timezone ?? getLocalTimeZone();
};

export const now = (): ZonedDateTime => {
  if (pinned !== undefined) {
    return parseAbsolute(pinned.instant, pinned.timezone);
  }

  return realNow(getLocalTimeZone());
};

export const today = (): CalendarDate => {
  return toCalendarDate(now());
};

export const currentDate = (): Date => {
  return now().toDate();
};

const millisInSecond = 1000;
export const secondsToMillis = (seconds: number): number => {
  return seconds * millisInSecond;
};
