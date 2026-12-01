import { runCron } from "@/lib/cron";
import { sendQuoteReminders } from "@/lib/services/reminder.service";

// Daily (vercel.json): quotes unanswered for 48h get one WhatsApp reminder.
export async function GET(req: Request) {
  return runCron(req, "quote-reminders", () => sendQuoteReminders());
}
