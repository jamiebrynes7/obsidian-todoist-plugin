import { getLocalTimeZone, today as realToday } from "@internationalized/date";
import { afterEach, describe, expect, it } from "vitest";

import { currentDate, now, pinClock, timezone, today } from "@/infra/time";

describe("pinned clock", () => {
  afterEach(() => {
    pinClock(undefined);
  });

  it("reports the pinned instant in the pinned timezone", () => {
    pinClock({ instant: "2026-03-04T23:30:00Z", timezone: "Asia/Tokyo" });

    expect(timezone()).toBe("Asia/Tokyo");
    expect(now().toString()).toBe("2026-03-05T08:30:00+09:00[Asia/Tokyo]");
    expect(today().toString()).toBe("2026-03-05");
    expect(currentDate().toISOString()).toBe("2026-03-04T23:30:00.000Z");
  });

  it("uses the system clock when nothing is pinned", () => {
    expect(timezone()).toBe(getLocalTimeZone());
    expect(today().compare(realToday(getLocalTimeZone()))).toBe(0);
  });
});
