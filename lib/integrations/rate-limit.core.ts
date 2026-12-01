// Framework-free rate-limit primitives, kept separate so they can be unit tested
// without the server-only guard or network clients.

export const RATE_LIMITS = {
  login: { max: 5, windowMs: 60_000 },
  otpSend: { max: 3, windowMs: 10 * 60_000 },
} as const;

// OTP *verify* is limited per code (attempts column on OtpCode), not here.
export type RateLimitBucket = keyof typeof RATE_LIMITS;

export interface RateLimitResult {
  success: boolean;
  remaining: number;
  /** Epoch ms when the oldest counted hit leaves the window. */
  resetAt: number;
}

/**
 * Sliding-window-counter estimate (the algorithm Upstash and Cloudflare use).
 * Two fixed windows are stored; the previous one is weighted by how much of it
 * still overlaps the sliding window. E.g. 30% into the current minute, 70% of
 * last minute's hits still count. Smooths out the "double burst" a plain
 * fixed window allows at the boundary, using just two counters.
 */
export function slidingWindowEstimate(
  previousCount: number,
  currentCount: number,
  elapsedInWindowMs: number,
  windowMs: number,
): number {
  const overlap = Math.max(0, 1 - elapsedInWindowMs / windowMs);
  return previousCount * overlap + currentCount;
}

/** Window number for a timestamp (all servers agree, since it's derived from wall-clock time). */
export function windowIndex(nowMs: number, windowMs: number): number {
  return Math.floor(nowMs / windowMs);
}

/** Sliding-log limiter for unit tests (single process only; production uses Postgres or Upstash). */
export class MemoryRateLimiter {
  private readonly hits = new Map<string, number[]>();

  constructor(private readonly now: () => number = Date.now) {}

  async limit(bucket: RateLimitBucket, key: string): Promise<RateLimitResult> {
    const { max, windowMs } = RATE_LIMITS[bucket];
    const id = `${bucket}:${key}`;
    const now = this.now();
    const recent = (this.hits.get(id) ?? []).filter((t) => now - t < windowMs);

    if (recent.length >= max) {
      this.hits.set(id, recent);
      return { success: false, remaining: 0, resetAt: recent[0]! + windowMs };
    }

    recent.push(now);
    this.hits.set(id, recent);
    return { success: true, remaining: max - recent.length, resetAt: recent[0]! + windowMs };
  }
}
