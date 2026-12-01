import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { deleteExpiredRateLimits, PostgresRateLimiter } from "@/lib/integrations/rate-limit.postgres";
import { createTestClient, resetDatabase } from "./test-db";

const client = createTestClient();
const MINUTE = 60_000;
// Start exactly at a window boundary so the maths in the assertions is easy to follow.
const T0 = 1_000 * MINUTE;

function clock(start = T0) {
  let now = start;
  return { now: () => now, set: (ms: number) => (now = ms) };
}

afterAll(async () => {
  await client.$disconnect();
});

beforeEach(async () => {
  await resetDatabase(client);
});

describe("PostgresRateLimiter", () => {
  it("allows 5 logins a minute, then blocks", async () => {
    const rl = new PostgresRateLimiter(client, clock().now);
    for (let i = 1; i <= 5; i++)
      expect(await rl.limit("login", "1.2.3.4")).toMatchObject({ success: true, remaining: 5 - i });
    expect(await rl.limit("login", "1.2.3.4")).toMatchObject({ success: false, remaining: 0 });
  });

  it("is atomic: of 20 simultaneous requests, exactly 5 get through", async () => {
    const rl = new PostgresRateLimiter(client, clock().now);
    const results = await Promise.all(Array.from({ length: 20 }, () => rl.limit("login", "attacker")));
    expect(results.filter((r) => r.success)).toHaveLength(5);
  });

  it("shares state between separate limiter instances (i.e. between servers)", async () => {
    const c = clock();
    const serverA = new PostgresRateLimiter(client, c.now);
    const serverB = new PostgresRateLimiter(client, c.now);
    for (let i = 0; i < 3; i++) await serverA.limit("login", "ip");
    for (let i = 0; i < 2; i++) await serverB.limit("login", "ip");
    expect((await serverA.limit("login", "ip")).success).toBe(false);
  });

  it("keeps keys and buckets independent", async () => {
    const rl = new PostgresRateLimiter(client, clock().now);
    for (let i = 0; i < 5; i++) await rl.limit("login", "a");
    expect((await rl.limit("login", "a")).success).toBe(false);
    expect((await rl.limit("login", "b")).success).toBe(true);
    expect((await rl.limit("otpSend", "a")).success).toBe(true);
  });

  it("slides: no double burst right after a window boundary, full reset after two windows", async () => {
    const c = clock();
    const rl = new PostgresRateLimiter(client, c.now);
    for (let i = 0; i < 5; i++) await rl.limit("login", "ip"); // fill minute 1

    // 1 second into minute 2: ~98% of minute 1 still counts, so still blocked.
    c.set(T0 + MINUTE + 1_000);
    expect((await rl.limit("login", "ip")).success).toBe(false);

    // Two full windows later nothing from minute 1 counts any more.
    c.set(T0 + 3 * MINUTE);
    expect((await rl.limit("login", "ip")).success).toBe(true);
  });

  it("enforces the OTP limit of 3 per 10 minutes", async () => {
    const rl = new PostgresRateLimiter(client, clock().now);
    for (let i = 0; i < 3; i++) expect((await rl.limit("otpSend", "9876543210")).success).toBe(true);
    expect((await rl.limit("otpSend", "9876543210")).success).toBe(false);
  });

  it("cleanup deletes only expired counters", async () => {
    const c = clock();
    const rl = new PostgresRateLimiter(client, c.now);
    await rl.limit("login", "old");
    c.set(T0 + 10 * MINUTE);
    await rl.limit("login", "fresh");

    const deleted = await deleteExpiredRateLimits(client, new Date(T0 + 10 * MINUTE));
    expect(deleted).toBe(1);
    expect(await client.rateLimit.count()).toBe(1);
  });
});
