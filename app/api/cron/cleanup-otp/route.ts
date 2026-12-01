import { runCron } from "@/lib/cron";
import { db } from "@/lib/db";
import { deleteExpiredRateLimits } from "@/lib/integrations/rate-limit.postgres";
import { deleteExpiredOtps } from "@/lib/services/otp.service";

// Daily (vercel.json): delete OTP codes that expired more than a day ago,
// and rate-limit counters whose windows are over.
export async function GET(req: Request) {
  return runCron(req, "cleanup-otp", async () => ({
    deleted: await deleteExpiredOtps(),
    rateLimitRowsDeleted: await deleteExpiredRateLimits(db),
  }));
}
