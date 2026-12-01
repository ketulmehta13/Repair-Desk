import "server-only";
import { db } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import { whatsapp } from "@/lib/integrations/whatsapp";
import { logger } from "@/lib/logger";
import { renderReminder, trackingUrl } from "@/lib/notifications/templates";
import { addDays } from "@/lib/time";

export const QUOTE_REMINDER_AFTER_MS = 48 * 60 * 60_000;
export const PICKUP_REMINDER_AFTER_DAYS = 7;

type Kind = "quote_reminder" | "pickup_reminder";

async function remind(kind: Kind, jobIds: string[], now: Date): Promise<{ sent: number; failed: number; skipped: number }> {
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  const flag = kind === "quote_reminder" ? "quoteReminderSentAt" : "pickupReminderSentAt";

  for (const jobId of jobIds) {
    // Claim first: only the run that flips the flag sends, so overlapping cron runs can't double-message.
    const claimed = await db.job.updateMany({ where: { id: jobId, [flag]: null }, data: { [flag]: now } });
    if (claimed.count === 0) {
      skipped += 1;
      continue;
    }

    const job = await db.job.findUniqueOrThrow({
      where: { id: jobId },
      select: {
        jobNumber: true,
        brand: true,
        model: true,
        trackingToken: true,
        quoteAmountPaise: true,
        finalAmountPaise: true,
        customer: { select: { name: true, phone: true } },
      },
    });
    const env = serverEnv();
    const body = renderReminder(kind, {
      shopName: env.SHOP_NAME,
      customerName: job.customer.name,
      jobNumber: job.jobNumber,
      device: `${job.brand} ${job.model}`,
      trackingUrl: trackingUrl(env.APP_URL, job.trackingToken),
      amountPaise: job.finalAmountPaise ?? job.quoteAmountPaise,
    });

    try {
      await whatsapp().send({ toPhone: job.customer.phone, body });
      await db.notification.create({ data: { jobId, template: kind, status: "SENT" } });
      sent += 1;
    } catch (error) {
      failed += 1;
      logger.error("reminder.failed", { kind, jobId, error });
      await db.notification
        .create({ data: { jobId, template: kind, status: "FAILED", error: error instanceof Error ? error.message.slice(0, 500) : "Unknown error" } })
        .catch(() => {});
      // Release the claim so tomorrow's run retries this customer.
      await db.job.update({ where: { id: jobId }, data: { [flag]: null } }).catch(() => {});
    }
  }
  return { sent, failed, skipped };
}

/** Quotes sent 48h+ ago with no answer and no reminder yet. */
export async function sendQuoteReminders(now: Date = new Date()) {
  const jobs = await db.job.findMany({
    where: { status: "QUOTE_SENT", quoteSentAt: { lte: new Date(now.getTime() - QUOTE_REMINDER_AFTER_MS) }, quoteReminderSentAt: null },
    select: { id: true },
    take: 500,
  });
  return { due: jobs.length, ...(await remind("quote_reminder", jobs.map((j) => j.id), now)) };
}

/** Devices ready 7+ days ago and still not collected (also flagged on the dashboard). */
export async function sendPickupReminders(now: Date = new Date()) {
  const jobs = await db.job.findMany({
    where: { status: { in: ["READY", "PAID"] }, readyAt: { lte: addDays(now, -PICKUP_REMINDER_AFTER_DAYS) }, pickupReminderSentAt: null },
    select: { id: true },
    take: 500,
  });
  return { due: jobs.length, ...(await remind("pickup_reminder", jobs.map((j) => j.id), now)) };
}
