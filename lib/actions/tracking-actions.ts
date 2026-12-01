"use server";

import { randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { paymentGateway } from "@/lib/integrations/razorpay";
import { razorpaySignature } from "@/lib/integrations/razorpay.core";
import { handleRazorpayWebhook } from "@/lib/services/razorpay-webhook.service";
import { decideQuote, requestCustomerOtp, startCustomerPayment, verifyCustomerOtp } from "@/lib/services/tracking.service";
import { toActionError } from "./result";
import type { ActionState } from "./state";

// Public (customer) actions. There's no login here: the tracking token identifies the job,
// and anything that changes it requires the OTP-verified, job-scoped session cookie.

const tokenSchema = z.string().regex(/^[A-Za-z0-9_-]{32}$/);
const parseToken = (token: string) => {
  const r = tokenSchema.safeParse(token);
  if (!r.success) throw new AppError("NOT_FOUND", "This tracking link isn't valid.");
  return r.data;
};

export async function requestOtpAction(token: string): Promise<ActionState> {
  try {
    const { maskedPhone } = await requestCustomerOtp(parseToken(token));
    return { status: "success", message: `We sent a 6-digit code on WhatsApp to ${maskedPhone}.` };
  } catch (error) {
    return toActionError(error, { action: "requestOtp" });
  }
}

export async function verifyOtpAction(token: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const code = z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Enter the 6-digit code")
      .safeParse(formData.get("code"));
    if (!code.success) throw new AppError("VALIDATION", "Enter the 6-digit code.", { fieldErrors: { code: ["Enter the 6-digit code"] } });
    await verifyCustomerOtp(parseToken(token), code.data);
    revalidatePath(`/track/${token}`);
    return { status: "success", message: "Verified. You can now continue." };
  } catch (error) {
    return toActionError(error, { action: "verifyOtp" });
  }
}

export async function decideQuoteAction(token: string, decision: "APPROVED" | "REJECTED", _prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const note = z.string().trim().max(300).optional().parse(formData.get("note") ?? undefined) || undefined;
    await decideQuote(parseToken(token), decision === "APPROVED" ? "APPROVED" : "REJECTED", note);
    revalidatePath(`/track/${token}`);
    return {
      status: "success",
      message: decision === "APPROVED" ? "Thanks! We'll start the repair." : "Got it. We'll get your device ready to collect.",
    };
  } catch (error) {
    return toActionError(error, { action: "decideQuote" });
  }
}

export async function payNowAction(token: string): Promise<ActionState> {
  let url: string;
  try {
    url = await startCustomerPayment(parseToken(token));
  } catch (error) {
    return toActionError(error, { action: "payNow" });
  }
  // Razorpay-hosted checkout (or the local mock checkout).
  redirect(url);
}

/**
 * Mock checkout only: simulates Razorpay by sending a SIGNED payment_link.paid webhook
 * through the exact same verification + idempotency path as real webhooks.
 */
export async function mockCompletePaymentAction(linkId: string): Promise<ActionState> {
  let token: string;
  try {
    if (paymentGateway().name !== "mock") throw new AppError("NOT_FOUND", "Not available.");
    const payment = await db.payment.findUnique({
      where: { razorpayPaymentLinkId: z.string().startsWith("plink_mock_").max(64).parse(linkId) },
      select: { amountPaise: true, jobId: true, job: { select: { trackingToken: true } } },
    });
    if (!payment) throw new AppError("NOT_FOUND", "Payment link not found.");
    token = payment.job.trackingToken;

    const body = JSON.stringify({
      event: "payment_link.paid",
      payload: {
        payment_link: { entity: { id: linkId, reference_id: payment.jobId, amount: payment.amountPaise, status: "paid" } },
        payment: { entity: { id: `pay_mock_${randomBytes(7).toString("hex")}`, amount: payment.amountPaise, status: "captured", method: "upi" } },
      },
    });
    const outcome = await handleRazorpayWebhook(body, razorpaySignature(body, paymentGateway().webhookSecret()!), `evt_mock_${randomBytes(8).toString("hex")}`);
    if (outcome.status !== "processed" && outcome.status !== "duplicate") {
      throw new AppError("INVALID_TRANSITION", outcome.status === "ignored" ? `Payment not applied: ${outcome.reason}.` : "Payment failed.");
    }
  } catch (error) {
    return toActionError(error, { action: "mockPay", linkId });
  }
  redirect(`/track/${token}?paid=1`);
}
