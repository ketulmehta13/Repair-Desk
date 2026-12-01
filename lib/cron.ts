import "server-only";
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { serverEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

/**
 * Vercel Cron calls our routes with "Authorization: Bearer <CRON_SECRET>".
 * Returns an error response to send back, or null when the request is authorised.
 */
export function rejectUnauthorisedCron(req: Request): NextResponse | null {
  const secret = serverEnv().CRON_SECRET;
  if (!secret) {
    logger.error("cron.misconfigured", { reason: "CRON_SECRET is not set" });
    return NextResponse.json({ error: { code: "INTERNAL", message: "Cron is not configured." } }, { status: 503 });
  }
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    logger.warn("cron.unauthorised", { path: new URL(req.url).pathname });
    return NextResponse.json({ error: { code: "UNAUTHENTICATED", message: "Unauthorised." } }, { status: 401 });
  }
  return null;
}

/** Wraps a cron job: auth, timing, structured logging, uniform JSON result. */
export async function runCron(req: Request, name: string, job: () => Promise<Record<string, number>>): Promise<NextResponse> {
  const denied = rejectUnauthorisedCron(req);
  if (denied) return denied;
  const started = Date.now();
  try {
    const result = await job();
    logger.info("cron.completed", { name, ms: Date.now() - started, ...result });
    return NextResponse.json({ ok: true, name, ...result });
  } catch (error) {
    logger.error("cron.failed", { name, ms: Date.now() - started, error });
    return NextResponse.json({ ok: false, name }, { status: 500 });
  }
}
