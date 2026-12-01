import "server-only";
import { createHmac } from "node:crypto";
import { serverEnv } from "@/lib/env";

export type KeyPurpose = "otp" | "customer-session" | "mock-razorpay-webhook";

/**
 * Derives an independent key per purpose from AUTH_SECRET, so one secret in the
 * environment backs several uses without them sharing a key (a leaked OTP hash
 * can't help forge a session cookie, etc.).
 */
export function deriveKey(purpose: KeyPurpose): string {
  return createHmac("sha256", serverEnv().AUTH_SECRET).update(`repairdesk:${purpose}`).digest("hex");
}
