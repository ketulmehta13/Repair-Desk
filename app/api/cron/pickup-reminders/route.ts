import { runCron } from "@/lib/cron";
import { sendPickupReminders } from "@/lib/services/reminder.service";

// Daily (vercel.json): devices ready but uncollected for 7 days get one reminder.
// The same jobs are flagged in the dashboard's "Needs attention" list.
export async function GET(req: Request) {
  return runCron(req, "pickup-reminders", () => sendPickupReminders());
}
