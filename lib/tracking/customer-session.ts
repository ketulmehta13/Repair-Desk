// Signed, short-lived proof that a customer verified the OTP for ONE job.
// Pure (key injected) so it can be unit tested; the cookie plumbing lives in tracking.service.
import { createHmac, timingSafeEqual } from "node:crypto";

export const CUSTOMER_SESSION_TTL_SECONDS = 30 * 60;

export interface CustomerSession {
  jobId: string;
  customerId: string;
  /** Expiry, epoch seconds. */
  exp: number;
}

const b64 = (s: string) => Buffer.from(s).toString("base64url");
const sign = (payload: string, key: string) => createHmac("sha256", key).update(payload).digest("base64url");

export function signCustomerSession(session: CustomerSession, key: string): string {
  const payload = b64(JSON.stringify(session));
  return `${payload}.${sign(payload, key)}`;
}

export function verifyCustomerSession(value: string | undefined, key: string, now: Date = new Date()): CustomerSession | null {
  if (!value) return null;
  const [payload, mac] = value.split(".");
  if (!payload || !mac) return null;
  const expected = Buffer.from(sign(payload, key));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString()) as CustomerSession;
    if (typeof session.jobId !== "string" || typeof session.customerId !== "string" || typeof session.exp !== "number") return null;
    return session.exp * 1000 > now.getTime() ? session : null;
  } catch {
    return null;
  }
}
