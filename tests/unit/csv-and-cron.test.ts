import { describe, expect, it, vi } from "vitest";

const env = vi.hoisted(() => ({ CRON_SECRET: "cron-secret-123" as string | undefined }));
vi.mock("@/lib/env", () => ({ serverEnv: () => env }));
vi.mock("@/lib/db", () => ({ db: {} }));

import { rejectUnauthorisedCron } from "@/lib/cron";
import { csvCell, paiseToRupeesString, toCsv } from "@/lib/csv";
import { parseReportRange } from "@/lib/services/report.service";

describe("CSV", () => {
  it("quotes commas, quotes and newlines (RFC 4180)", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a, b")).toBe('"a, b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
    expect(csvCell(null)).toBe("");
  });

  it.each(["=HYPERLINK(\"http://evil\")", "+1+1", "-cmd", "@SUM(A1)", "\tx"])("neutralises formula injection in %j", (v) => {
    expect(csvCell(v).replace(/^"/, "")).toMatch(/^'/);
  });

  it("leaves real numbers alone", () => {
    expect(csvCell(-12.5)).toBe("-12.5");
    expect(csvCell("-1499.50")).toBe("-1499.50");
  });

  it("adds a UTF-8 BOM and CRLF line endings", () => {
    const csv = toCsv(["A", "B"], [["₹ name", 1]]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toBe("﻿A,B\r\n₹ name,1\r\n");
  });

  it("formats paise as plain rupees", () => {
    expect(paiseToRupeesString(149950)).toBe("1499.50");
    expect(paiseToRupeesString(0)).toBe("0.00");
  });
});

describe("parseReportRange (shop dates)", () => {
  const now = new Date("2026-12-01T06:30:00Z"); // 12:00 IST

  it("defaults to the last 30 days ending today", () => {
    expect(parseReportRange({}, now)).toMatchObject({ from: "2026-11-02", to: "2026-12-01" });
  });

  it("uses IST day boundaries", () => {
    const r = parseReportRange({ from: "2026-11-01", to: "2026-11-30" }, now);
    expect(r.start.toISOString()).toBe("2026-10-31T18:30:00.000Z");
    expect(r.end.toISOString()).toBe("2026-11-30T18:29:59.999Z");
  });

  it("repairs bad input instead of failing", () => {
    expect(parseReportRange({ from: "garbage", to: "2026-11-10" }, now).to).toBe("2026-11-10");
    expect(parseReportRange({ from: "2026-12-01", to: "2026-11-01" }, now)).toMatchObject({ from: "2026-11-01", to: "2026-11-01" });
  });

  it("caps very long ranges", () => {
    const r = parseReportRange({ from: "2020-01-01", to: "2026-12-01" }, now);
    expect(r.from > "2025-11-01").toBe(true);
  });
});

describe("cron authorisation", () => {
  const req = (auth?: string) => new Request("https://x/api/cron/test", { headers: auth ? { authorization: auth } : {} });

  it("accepts the exact Bearer secret", () => {
    expect(rejectUnauthorisedCron(req("Bearer cron-secret-123"))).toBeNull();
  });

  it.each([undefined, "Bearer wrong", "cron-secret-123", "Bearer cron-secret-1234"])("rejects %s with 401", (auth) => {
    expect(rejectUnauthorisedCron(req(auth))?.status).toBe(401);
  });

  it("refuses to run (503) if CRON_SECRET isn't configured", () => {
    env.CRON_SECRET = undefined;
    expect(rejectUnauthorisedCron(req("Bearer anything"))?.status).toBe(503);
    env.CRON_SECRET = "cron-secret-123";
  });
});
