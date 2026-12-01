import { describe, expect, it } from "vitest";
import { JobStatus } from "@/lib/generated/prisma/enums";
import { formatJobNumber } from "@/lib/jobs/job-number";
import {
  ALL_JOB_STATUSES,
  CLOSED_JOB_STATUSES,
  JOB_STATUS_META,
  OPEN_JOB_STATUSES,
  getJobProgress,
} from "@/lib/jobs/status";
import { pageWindow } from "@/components/common/pagination";

describe("job status metadata", () => {
  it("covers every Prisma JobStatus", () => {
    expect(new Set(ALL_JOB_STATUSES)).toEqual(new Set(Object.values(JobStatus)));
  });

  it("starts at 10% and ends at 100% on the happy path", () => {
    expect(getJobProgress("RECEIVED")).toBe(10);
    expect(getJobProgress("DELIVERED")).toBe(100);
  });

  it("increases strictly along the happy path", () => {
    const path = ["RECEIVED", "DIAGNOSED", "QUOTE_SENT", "APPROVED", "IN_REPAIR", "READY", "PAID", "DELIVERED"] as const;
    const values = path.map(getJobProgress);
    for (let i = 1; i < values.length; i++) expect(values[i]).toBeGreaterThan(values[i - 1]!);
  });

  it("partitions statuses into open and closed", () => {
    const all = [...OPEN_JOB_STATUSES, ...CLOSED_JOB_STATUSES];
    expect(all).toHaveLength(ALL_JOB_STATUSES.length);
    expect(new Set(all).size).toBe(all.length);
  });

  it("uses the spec's badge tones", () => {
    expect(JOB_STATUS_META.QUOTE_SENT.tone).toBe("warning");
    expect(JOB_STATUS_META.READY.tone).toBe("ready");
    expect(JOB_STATUS_META.DELIVERED.tone).toBe("success");
    expect(JOB_STATUS_META.CANCELLED.tone).toBe("danger");
    expect(JOB_STATUS_META.IN_REPAIR.tone).toBe("info");
    expect(JOB_STATUS_META.RECEIVED.tone).toBe("neutral");
  });
});

describe("formatJobNumber", () => {
  it("formats RD numbers", () => {
    expect(formatJobNumber(1042)).toBe("RD-1042");
  });

  it.each([0, -1, 1.5])("rejects %s", (n) => {
    expect(() => formatJobNumber(n)).toThrow(RangeError);
  });
});

describe("pageWindow", () => {
  it("lists all pages when there are few", () => {
    expect(pageWindow(2, 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it("collapses long ranges with gaps around the current page", () => {
    expect(pageWindow(5, 10)).toEqual([1, 2, "gap", 4, 5, 6, "gap", 9, 10]);
    expect(pageWindow(1, 10)).toEqual([1, 2, "gap", 9, 10]);
  });
});
