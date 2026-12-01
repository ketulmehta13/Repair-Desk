import { describe, expect, it } from "vitest";
import { addDays, startOfShopDay } from "@/lib/time";

describe("startOfShopDay (IST, UTC+05:30)", () => {
  it("returns 18:30 UTC of the previous UTC day for a midday IST instant", () => {
    // 2026-12-01 12:00 IST = 06:30 UTC
    expect(startOfShopDay(new Date("2026-12-01T06:30:00Z")).toISOString()).toBe("2026-11-30T18:30:00.000Z");
  });

  it("treats 00:10 IST as the new shop day even though UTC is still the previous date", () => {
    // 2026-12-02 00:10 IST = 2026-12-01 18:40 UTC
    expect(startOfShopDay(new Date("2026-12-01T18:40:00Z")).toISOString()).toBe("2026-12-01T18:30:00.000Z");
  });

  it("treats 23:50 IST as still the same shop day", () => {
    // 2026-12-01 23:50 IST = 2026-12-01 18:20 UTC
    expect(startOfShopDay(new Date("2026-12-01T18:20:00Z")).toISOString()).toBe("2026-11-30T18:30:00.000Z");
  });

  it("is idempotent", () => {
    const start = startOfShopDay(new Date("2026-06-15T10:00:00Z"));
    expect(startOfShopDay(start).getTime()).toBe(start.getTime());
  });
});

describe("addDays", () => {
  it("adds and subtracts whole days", () => {
    const d = new Date("2026-12-01T00:00:00Z");
    expect(addDays(d, 7).toISOString()).toBe("2026-12-08T00:00:00.000Z");
    expect(addDays(d, -1).toISOString()).toBe("2026-11-30T00:00:00.000Z");
  });
});
