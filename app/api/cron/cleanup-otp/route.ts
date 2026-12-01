import { runCron } from "@/lib/cron";
import { deleteExpiredOtps } from "@/lib/services/otp.service";

// Daily (vercel.json): delete OTP codes that expired more than a day ago.
export async function GET(req: Request) {
  return runCron(req, "cleanup-otp", async () => ({ deleted: await deleteExpiredOtps() }));
}
