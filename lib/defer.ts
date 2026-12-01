import "server-only";
import { after } from "next/server";
import { logger } from "@/lib/logger";

/**
 * Runs work after the response is sent (notifications etc.). On Vercel, `after`
 * keeps the function alive until the task finishes. Outside a request (scripts,
 * tests) it falls back to a detached promise. Errors are always logged, never thrown.
 */
export function deferAfterResponse(task: () => Promise<void>) {
  const safe = () => task().catch((error) => logger.error("deferred_task.failed", { error }));
  try {
    after(safe);
  } catch {
    void safe();
  }
}
