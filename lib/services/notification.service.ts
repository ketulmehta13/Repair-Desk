import "server-only";
import { db } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import type { JobStatus } from "@/lib/generated/prisma/enums";
import { whatsapp, type WhatsAppAdapter } from "@/lib/integrations/whatsapp";
import { logger } from "@/lib/logger";
import { renderJobStatusMessage, trackingUrl } from "@/lib/notifications/templates";

export interface JobNotifier {
  /** Must never throw: notification failures are logged and recorded, never surfaced. */
  jobStatusChanged(jobId: string, status: JobStatus): Promise<void>;
}

/** Sends the WhatsApp update for a status and records the outcome in `notifications`. */
export function createJobNotifier(deps: { adapter?: () => WhatsAppAdapter } = {}): JobNotifier {
  const adapter = deps.adapter ?? whatsapp;

  return {
    async jobStatusChanged(jobId, status) {
      let template: string | undefined;
      try {
        const job = await db.job.findUnique({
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
        if (!job) return;

        const env = serverEnv();
        const message = renderJobStatusMessage(status, {
          shopName: env.SHOP_NAME,
          customerName: job.customer.name,
          jobNumber: job.jobNumber,
          device: `${job.brand} ${job.model}`,
          trackingUrl: trackingUrl(env.APP_URL, job.trackingToken),
          amountPaise: job.finalAmountPaise ?? job.quoteAmountPaise,
        });
        if (!message) return;
        template = message.template;

        await adapter().send({ toPhone: job.customer.phone, body: message.body });
        await db.notification.create({ data: { jobId, template, status: "SENT" } });
      } catch (error) {
        logger.error("notification.failed", { jobId, status, template, error });
        // Recording the failure is best-effort too; a DB outage must not escalate.
        if (template) {
          await db.notification
            .create({
              data: {
                jobId,
                template,
                status: "FAILED",
                error: error instanceof Error ? error.message.slice(0, 500) : "Unknown error",
              },
            })
            .catch((recordError) => logger.error("notification.record_failed", { jobId, error: recordError }));
        }
      }
    },
  };
}
