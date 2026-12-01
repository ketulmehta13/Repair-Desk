import "server-only";
import type { PrismaClient } from "@/lib/generated/prisma/client";
import { Prisma } from "@/lib/generated/prisma/client";
import {
  RATE_LIMITS,
  slidingWindowEstimate,
  windowIndex,
  type RateLimitBucket,
  type RateLimitResult,
} from "./rate-limit.core";

/**
 * Rate limiter backed by the app's own Postgres database — no extra service needed.
 *
 * Why Postgres: on Vercel the app runs as many short-lived instances, so an
 * in-memory counter isn't shared and resets constantly. Every instance already
 * talks to the same database, so counters stored there are shared and durable.
 *
 * How:
 *  - One row per (bucket, key, fixed window), e.g. "login:203.0.113.7:29581234".
 *  - Each request does ONE atomic upsert that increments and returns the new
 *    count (INSERT … ON CONFLICT DO UPDATE … RETURNING). Postgres serialises
 *    concurrent increments on the same row, so 20 simultaneous requests get
 *    counts 1..20 and exactly `max` of them pass — no race window.
 *  - The previous window's count is weighted in (sliding window), so limits
 *    can't be doubled by bursting across a window boundary.
 *  - Blocked attempts are counted too, so hammering keeps you blocked.
 *  - Rows expire after two windows; the daily cleanup cron deletes them.
 */
export class PostgresRateLimiter {
  constructor(
    private readonly client: PrismaClient,
    private readonly now: () => number = Date.now,
  ) {}

  async limit(bucket: RateLimitBucket, key: string): Promise<RateLimitResult> {
    const { max, windowMs } = RATE_LIMITS[bucket];
    const nowMs = this.now();
    const index = windowIndex(nowMs, windowMs);
    const windowStart = index * windowMs;
    const currentKey = `${bucket}:${key}:${index}`;
    const previousKey = `${bucket}:${key}:${index - 1}`;
    const expiresAt = new Date(windowStart + 2 * windowMs);

    const [rows, previous] = await Promise.all([
      this.client.$queryRaw<{ count: number }[]>(Prisma.sql`
        INSERT INTO rate_limits ("key", "count", "expiresAt")
        VALUES (${currentKey}, 1, ${expiresAt})
        ON CONFLICT ("key") DO UPDATE SET "count" = rate_limits."count" + 1
        RETURNING "count"
      `),
      this.client.rateLimit.findUnique({ where: { key: previousKey }, select: { count: true } }),
    ]);

    const current = Number(rows[0]?.count ?? 1);
    const estimate = slidingWindowEstimate(previous?.count ?? 0, current, nowMs - windowStart, windowMs);
    const success = estimate <= max;
    return {
      success,
      remaining: Math.max(0, Math.floor(max - estimate)),
      // Conservative: by the end of the next window the previous window no longer counts.
      resetAt: success ? windowStart + windowMs : windowStart + 2 * windowMs,
    };
  }
}

/** Deletes counters whose windows are over (called by the daily cleanup cron). */
export async function deleteExpiredRateLimits(client: PrismaClient, now: Date = new Date()): Promise<number> {
  const { count } = await client.rateLimit.deleteMany({ where: { expiresAt: { lt: now } } });
  return count;
}
