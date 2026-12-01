import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { db } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { RATE_LIMITS, type RateLimitBucket, type RateLimitResult } from "./rate-limit.core";
import { PostgresRateLimiter } from "./rate-limit.postgres";

export { RATE_LIMITS, type RateLimitBucket, type RateLimitResult };

export interface RateLimiterAdapter {
  limit(bucket: RateLimitBucket, key: string): Promise<RateLimitResult>;
}

/** Optional: Upstash Redis, if you'd rather keep counters out of Postgres. */
class UpstashRateLimiter implements RateLimiterAdapter {
  private readonly limiters: Record<RateLimitBucket, Ratelimit>;

  constructor(redis: Redis) {
    const make = (bucket: RateLimitBucket) =>
      new Ratelimit({
        redis,
        prefix: `rd:rl:${bucket}`,
        limiter: Ratelimit.slidingWindow(RATE_LIMITS[bucket].max, `${RATE_LIMITS[bucket].windowMs} ms`),
      });
    this.limiters = { login: make("login"), otpSend: make("otpSend") };
  }

  async limit(bucket: RateLimitBucket, key: string): Promise<RateLimitResult> {
    const res = await this.limiters[bucket].limit(key);
    return { success: res.success, remaining: res.remaining, resetAt: res.reset };
  }
}

let instance: RateLimiterAdapter | undefined;

/**
 * Default: counters in the app's own Postgres (shared by every server instance,
 * no extra service). Upstash is used only if its keys are configured.
 */
export function rateLimiter(): RateLimiterAdapter {
  if (instance) return instance;
  const env = serverEnv();
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    logger.info("rate-limit: using Upstash Redis");
    instance = new UpstashRateLimiter(
      new Redis({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN }),
    );
  } else {
    instance = new PostgresRateLimiter(db);
  }
  return instance;
}
