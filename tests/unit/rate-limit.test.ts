import { describe, expect, it } from "vitest";
import { MemoryRateLimiter, RATE_LIMITS, slidingWindowEstimate, windowIndex } from "@/lib/integrations/rate-limit.core";

describe("sliding window maths", () => {
  it("weights the previous window by how much of it still overlaps", () => {
    expect(slidingWindowEstimate(10, 2, 0, 60_000)).toBe(12); // start of window: all of previous counts
    expect(slidingWindowEstimate(10, 2, 30_000, 60_000)).toBe(7); // halfway: half of previous
    expect(slidingWindowEstimate(10, 2, 60_000, 60_000)).toBe(2); // end: none of previous
  });

  it("numbers windows identically on every server", () => {
    expect(windowIndex(119_999, 60_000)).toBe(1);
    expect(windowIndex(120_000, 60_000)).toBe(2);
  });
});

function clock(start = 1_000_000) {
  let now = start;
  return { now: () => now, advance: (ms: number) => (now += ms) };
}

describe("MemoryRateLimiter", () => {
  it("allows 5 logins per minute per key, then blocks", async () => {
    const c = clock();
    const rl = new MemoryRateLimiter(c.now);

    for (let i = 0; i < RATE_LIMITS.login.max; i++) {
      expect((await rl.limit("login", "1.2.3.4")).success).toBe(true);
    }
    const blocked = await rl.limit("login", "1.2.3.4");
    expect(blocked.success).toBe(false);
    expect(blocked.remaining).toBe(0);
  });

  it("frees capacity once the oldest hit leaves the sliding window", async () => {
    const c = clock();
    const rl = new MemoryRateLimiter(c.now);
    for (let i = 0; i < 5; i++) await rl.limit("login", "ip");
    expect((await rl.limit("login", "ip")).success).toBe(false);

    c.advance(60_000);
    expect((await rl.limit("login", "ip")).success).toBe(true);
  });

  it("tracks keys and buckets independently", async () => {
    const rl = new MemoryRateLimiter(clock().now);
    for (let i = 0; i < 5; i++) await rl.limit("login", "a");
    expect((await rl.limit("login", "a")).success).toBe(false);
    expect((await rl.limit("login", "b")).success).toBe(true);
    expect((await rl.limit("otpSend", "a")).success).toBe(true);
  });

  it("allows only 3 OTP sends per 10 minutes per phone", async () => {
    const c = clock();
    const rl = new MemoryRateLimiter(c.now);
    for (let i = 0; i < 3; i++) expect((await rl.limit("otpSend", "9876543210")).success).toBe(true);
    expect((await rl.limit("otpSend", "9876543210")).success).toBe(false);

    c.advance(9 * 60_000);
    expect((await rl.limit("otpSend", "9876543210")).success).toBe(false);
    c.advance(60_000);
    expect((await rl.limit("otpSend", "9876543210")).success).toBe(true);
  });

  it("reports remaining capacity", async () => {
    const rl = new MemoryRateLimiter(clock().now);
    expect((await rl.limit("login", "x")).remaining).toBe(4);
    expect((await rl.limit("login", "x")).remaining).toBe(3);
  });
});
