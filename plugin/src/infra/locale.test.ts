import { afterEach, describe, expect, it } from "vitest";

import { locale, pinLocale } from "@/infra/locale";

describe("pinned locale", () => {
  afterEach(() => {
    pinLocale(undefined);
  });

  it("reports the pinned locale", () => {
    pinLocale("fr-CA");

    expect(locale()).toBe("fr-CA");
  });

  it("uses the system locale when nothing is pinned", () => {
    expect(locale()).toBe(new Intl.DateTimeFormat(undefined).resolvedOptions().locale);
  });
});
