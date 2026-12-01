import "server-only";
import { createHash } from "node:crypto";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { Prisma } from "@/lib/generated/prisma/client";
import { paymentGateway } from "@/lib/integrations/razorpay";
import { isPaymentLinkPaid, verifyRazorpaySignature } from "@/lib/integrations/razorpay.core";
import { logger } from "@/lib/logger";
import { transitionJob } from "./job.service";

export type WebhookOutcome =
  | { status: "invalid_signature"; httpStatus: 401 }
  | { status: "bad_request"; httpStatus: 400 }
  | { status: "duplicate"; httpStatus: 200 }
  | { status: "ignored"; httpStatus: 200; reason: string }
  | { status: "processed"; httpStatus: 200; jobId: string };

/**
 * Verified, idempotent handling of Razorpay webhooks.
 *  1. Verify the HMAC signature over the exact raw body.
 *  2. Record the event id (unique) — a replay hits the unique constraint and is a no-op.
 *  3. For payment_link.paid: match the link to our Payment, check the amount, then
 *     transitionJob(…, PAID, SYSTEM). If anything unexpected fails, the event record is
 *     removed so Razorpay's automatic retry can process it again.
 */
export async function handleRazorpayWebhook(rawBody: string, signature: string | null, eventIdHeader: string | null): Promise<WebhookOutcome> {
  const secret = paymentGateway().webhookSecret();
  if (!secret || !verifyRazorpaySignature(rawBody, signature, secret)) {
    logger.warn("webhook.razorpay.invalid_signature", { hasSignature: Boolean(signature) });
    return { status: "invalid_signature", httpStatus: 401 };
  }

  let body: unknown;
  try {
    body = JSON.parse(rawBody);
  } catch {
    return { status: "bad_request", httpStatus: 400 };
  }

  // Razorpay sends a unique x-razorpay-event-id per event; fall back to a body hash.
  const eventId = eventIdHeader?.trim() || `sha256:${createHash("sha256").update(rawBody).digest("hex")}`;
  try {
    await db.webhookEvent.create({ data: { provider: "razorpay", eventId } });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      logger.info("webhook.razorpay.duplicate", { eventId });
      return { status: "duplicate", httpStatus: 200 };
    }
    throw error;
  }

  try {
    if (!isPaymentLinkPaid(body)) {
      const event = (body as { event?: string })?.event ?? "unknown";
      logger.info("webhook.razorpay.ignored_event", { eventId, event });
      return { status: "ignored", httpStatus: 200, reason: `event ${event}` };
    }

    const linkId = body.payload.payment_link.entity.id;
    const paymentId = body.payload.payment.entity.id;
    const amount = body.payload.payment.entity.amount;

    const payment = await db.payment.findUnique({
      where: { razorpayPaymentLinkId: linkId },
      select: { id: true, jobId: true, amountPaise: true, status: true },
    });
    if (!payment) {
      logger.warn("webhook.razorpay.unknown_link", { eventId, linkId });
      return { status: "ignored", httpStatus: 200, reason: "unknown payment link" };
    }
    if (amount !== payment.amountPaise) {
      // Never mark a job paid for the wrong amount; needs a human to look at it.
      logger.error("webhook.razorpay.amount_mismatch", { eventId, linkId, expected: payment.amountPaise, received: amount });
      return { status: "ignored", httpStatus: 200, reason: "amount mismatch" };
    }

    try {
      await transitionJob(payment.jobId, "PAID", { type: "SYSTEM", source: "razorpay_webhook" }, {
        payment: { razorpayPaymentId: paymentId, razorpayPaymentLinkId: linkId },
      });
    } catch (error) {
      if (error instanceof AppError && ["INVALID_TRANSITION", "CONFLICT"].includes(error.code)) {
        // e.g. already marked paid in cash: money arrived twice → flag for refund, don't fail the webhook.
        logger.error("webhook.razorpay.payment_on_closed_job", { eventId, jobId: payment.jobId, paymentId, reason: error.message });
        return { status: "ignored", httpStatus: 200, reason: error.message };
      }
      throw error;
    }

    logger.info("webhook.razorpay.processed", { eventId, jobId: payment.jobId, paymentId });
    return { status: "processed", httpStatus: 200, jobId: payment.jobId };
  } catch (error) {
    // Unexpected failure: forget the event so the retry isn't mistaken for a duplicate.
    await db.webhookEvent.delete({ where: { eventId } }).catch(() => {});
    logger.error("webhook.razorpay.failed", { eventId, error });
    throw error;
  }
}
