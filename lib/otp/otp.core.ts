// Pure OTP logic (no I/O): generation, hashing and the expiry/attempt checks.
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

export const OTP_LENGTH = 6;
export const OTP_TTL_MS = 5 * 60_000;
export const OTP_MAX_ATTEMPTS = 5;

/** Uniform 6-digit code from a CSPRNG (Math.random is not acceptable for secrets). */
export function generateOtp(): string {
  return String(randomInt(0, 10 ** OTP_LENGTH)).padStart(OTP_LENGTH, "0");
}

/**
 * Keyed hash (HMAC-SHA256) bound to the phone number. A 6-digit code has only a
 * million values, so a plain hash would be brute-forced instantly from a DB leak;
 * the server-side key makes the stored hash useless on its own.
 */
export function hashOtp(phone: string, code: string, key: string): string {
  return createHmac("sha256", key).update(`${phone}:${code}`).digest("hex");
}

export interface OtpRecord {
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  usedAt: Date | null;
}

export type OtpCheck =
  | { ok: true }
  | { ok: false; reason: "used" | "expired" | "locked" }
  | { ok: false; reason: "mismatch"; attemptsLeft: number };

export function checkOtp(record: OtpRecord, phone: string, code: string, key: string, now: Date): OtpCheck {
  if (record.usedAt) return { ok: false, reason: "used" };
  if (record.expiresAt.getTime() <= now.getTime()) return { ok: false, reason: "expired" };
  // Checked BEFORE comparing, so even the right code is refused once the code is locked.
  if (record.attempts >= OTP_MAX_ATTEMPTS) return { ok: false, reason: "locked" };

  const expected = Buffer.from(record.codeHash, "hex");
  const given = Buffer.from(hashOtp(phone, code.trim(), key), "hex");
  if (/^\d{6}$/.test(code.trim()) && expected.length === given.length && timingSafeEqual(expected, given)) {
    return { ok: true };
  }
  return { ok: false, reason: "mismatch", attemptsLeft: Math.max(0, OTP_MAX_ATTEMPTS - (record.attempts + 1)) };
}
