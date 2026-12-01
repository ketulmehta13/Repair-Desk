// Razorpay webhook signature helpers (pure, unit tested).
import { createHmac, timingSafeEqual } from "node:crypto";

/** Razorpay signs the exact raw request body with HMAC-SHA256 (hex) using the webhook secret. */
export function razorpaySignature(rawBody: string, secret: string): string {
  return createHmac("sha256", secret).update(rawBody).digest("hex");
}

/** Constant-time comparison; rejects missing or malformed signatures. */
export function verifyRazorpaySignature(rawBody: string, signature: string | null, secret: string): boolean {
  if (!signature || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = Buffer.from(razorpaySignature(rawBody, secret), "hex");
  const given = Buffer.from(signature, "hex");
  return expected.length === given.length && timingSafeEqual(expected, given);
}

/** The parts of a `payment_link.paid` event we rely on. */
export interface PaymentLinkPaidEvent {
  event: "payment_link.paid";
  payload: {
    payment_link: { entity: { id: string; reference_id?: string; amount: number; status: string } };
    payment: { entity: { id: string; amount: number; status: string; method?: string } };
  };
}

export function isPaymentLinkPaid(body: unknown): body is PaymentLinkPaidEvent {
  const b = body as PaymentLinkPaidEvent;
  return (
    b?.event === "payment_link.paid" &&
    typeof b.payload?.payment_link?.entity?.id === "string" &&
    typeof b.payload?.payment?.entity?.id === "string" &&
    Number.isInteger(b.payload?.payment?.entity?.amount)
  );
}
