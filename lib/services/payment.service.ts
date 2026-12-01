import "server-only";
import { db } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { paymentGateway } from "@/lib/integrations/razorpay";
import { payableAmountPaise } from "@/lib/jobs/transitions";
import { logger } from "@/lib/logger";
import { trackingUrl } from "@/lib/notifications/templates";

/**
 * Returns the job's open payment link, creating one if needed. Runs under a row lock
 * on the job so two quick "Pay now" clicks (or the READY hook racing a click) can't
 * create two links for the same bill.
 */
export async function ensurePaymentLink(jobId: string): Promise<{ url: string; linkId: string }> {
  return db.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM jobs WHERE id = ${jobId} FOR UPDATE`;
      const job = await tx.job.findUnique({
        where: { id: jobId },
        select: {
          id: true,
          jobNumber: true,
          status: true,
          brand: true,
          model: true,
          trackingToken: true,
          quoteAmountPaise: true,
          finalAmountPaise: true,
          customer: { select: { name: true, phone: true, email: true } },
        },
      });
      if (!job) throw new AppError("NOT_FOUND", "Job not found.");
      if (job.status !== "READY") throw new AppError("INVALID_TRANSITION", "This job isn't waiting for payment.");
      const amountPaise = payableAmountPaise(job);
      if (!amountPaise) throw new AppError("VALIDATION", "This job has no amount to pay.");

      const existing = await tx.payment.findFirst({
        where: { jobId, method: "ONLINE", status: "CREATED", amountPaise, linkUrl: { not: null } },
        orderBy: { createdAt: "desc" },
      });
      if (existing?.linkUrl && existing.razorpayPaymentLinkId) {
        return { url: existing.linkUrl, linkId: existing.razorpayPaymentLinkId };
      }

      const link = await paymentGateway().createPaymentLink({
        amountPaise,
        referenceId: job.id,
        description: `${serverEnv().SHOP_NAME} · ${job.jobNumber} · ${job.brand} ${job.model}`,
        customer: job.customer,
        callbackUrl: `${trackingUrl(serverEnv().APP_URL, job.trackingToken)}?paid=1`,
      });
      await tx.payment.create({
        data: {
          jobId,
          method: "ONLINE",
          status: "CREATED",
          amountPaise,
          razorpayPaymentLinkId: link.id,
          linkUrl: link.shortUrl,
        },
      });
      logger.info("payment.link.ready", { jobId, linkId: link.id, amountPaise, gateway: paymentGateway().name });
      return { url: link.shortUrl, linkId: link.id };
    },
    // Allow time for the gateway call made while holding the lock.
    { timeout: 20_000 },
  );
}
