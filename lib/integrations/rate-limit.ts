import "server-only";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import { serverEnv } from "@/lib/env";
import { logger } from "@/lib/logger";
import { MemoryRateLimiter, RATE_LIMITS, type RateLimitBucket, type RateLimitResult } from "./rate-limit.core";

export { RATE_LIMITS, type RateLimitBucket, type RateLimitResult };

export interface RateLimiterAdapter {
  limit(bucket: RateLimitBucket, key: string): Promise<RateLimitResult>;
}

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

export function rateLimiter(): RateLimiterAdapter {
  if (instance) return instance;
  const env = serverEnv();
  if (env.UPSTASH_REDIS_REST_URL && env.UPSTASH_REDIS_REST_TOKEN) {
    instance = new UpstashRateLimiter(
      new Redis({ url: env.UPSTASH_REDIS_REST_URL, token: env.UPSTASH_REDIS_REST_TOKEN }),
    );
  } else {
    logger.warn("rate-limit: Upstash not configured, using in-memory limiter (not shared across instances)");
    instance = new MemoryRateLimiter();
  }
  return instance;
}
