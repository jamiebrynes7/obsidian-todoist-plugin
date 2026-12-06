import { describe, expect, it } from "vitest";

import { userInfoSchema } from "@/api/domain/user";

const parse = (overrides: Record<string, unknown>) =>
  userInfoSchema.parse({
    id: "user-1",
    isPremium: true,
    tzInfo: { timezone: "Europe/London" },
    ...overrides,
  });

describe("userInfoSchema", () => {
  it("reads week settings and the date format", () => {
    expect(parse({ nextWeek: 5, dateFormat: 1 })).toMatchObject({
      nextWeek: 5,
      dateFormat: "mdy",
    });
    expect(parse({ dateFormat: 0 }).dateFormat).toBe("dmy");
  });

  it("defaults missing week settings and date format", () => {
    expect(parse({})).toMatchObject({ nextWeek: 1, dateFormat: "dmy" });
  });

  it.each([{ nextWeek: 8 }, { dateFormat: 2 }])("rejects a malformed %o", (field) => {
    expect(() => parse(field)).toThrow();
  });
});
