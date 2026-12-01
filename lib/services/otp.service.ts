import "server-only";
import { deriveKey } from "@/lib/crypto/keys";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { rateLimiter } from "@/lib/integrations/rate-limit";
import { maskPhone, whatsapp } from "@/lib/integrations/whatsapp";
import { logger } from "@/lib/logger";
import { OTP_MAX_ATTEMPTS, OTP_TTL_MS, checkOtp, generateOtp, hashOtp } from "@/lib/otp/otp.core";
import { serverEnv } from "@/lib/env";

/** Sends a fresh 6-digit code to the customer's WhatsApp. Earlier unused codes stop working. */
export async function sendOtp(phone: string, now: Date = new Date()): Promise<{ maskedPhone: string }> {
  const rl = await rateLimiter().limit("otpSend", phone);
  if (!rl.success) {
    const minutes = Math.max(1, Math.ceil((rl.resetAt - now.getTime()) / 60_000));
    throw new AppError("RATE_LIMITED", `Too many codes requested. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`);
  }

  const code = generateOtp();
  const record = await db.$transaction(async (tx) => {
    // Only the newest code is valid.
    await tx.otpCode.updateMany({ where: { phone, usedAt: null, expiresAt: { gt: now } }, data: { expiresAt: now } });
    return tx.otpCode.create({
      data: { phone, codeHash: hashOtp(phone, code, deriveKey("otp")), expiresAt: new Date(now.getTime() + OTP_TTL_MS) },
    });
  });

  try {
    await whatsapp().send({
      toPhone: phone,
      body: `${code} is your ${serverEnv().SHOP_NAME} verification code. It expires in 5 minutes. Never share it with anyone.`,
    });
  } catch (error) {
    await db.otpCode.delete({ where: { id: record.id } }).catch(() => {});
    logger.error("otp.send_failed", { to: maskPhone(phone), error });
    throw new AppError("INTERNAL", "We couldn't send the code. Please try again in a moment.");
  }
  logger.info("otp.sent", { to: maskPhone(phone) });
  return { maskedPhone: maskPhone(phone) };
}

/**
 * Checks a code against the phone's newest unused code. The attempt counter is
 * incremented atomically BEFORE comparing, so parallel guesses can't exceed the limit.
 */
export async function verifyOtp(phone: string, code: string, now: Date = new Date()): Promise<void> {
  const record = await db.otpCode.findFirst({ where: { phone, usedAt: null }, orderBy: { createdAt: "desc" } });
  if (!record || record.expiresAt <= now) throw new AppError("VALIDATION", "This code has expired. Request a new one.");

  const claimed = await db.otpCode.updateMany({
    where: { id: record.id, usedAt: null, attempts: { lt: OTP_MAX_ATTEMPTS } },
    data: { attempts: { increment: 1 } },
  });
  if (claimed.count === 0) {
    throw new AppError("RATE_LIMITED", "Too many wrong attempts. Request a new code.");
  }

  const result = checkOtp(record, phone, code, deriveKey("otp"), now);
  if (!result.ok) {
    logger.info("otp.verify_failed", { to: maskPhone(phone), reason: result.reason });
    switch (result.reason) {
      case "mismatch":
        throw new AppError(
          result.attemptsLeft > 0 ? "VALIDATION" : "RATE_LIMITED",
          result.attemptsLeft > 0
            ? `That code isn't right. ${result.attemptsLeft} attempt${result.attemptsLeft === 1 ? "" : "s"} left.`
            : "Too many wrong attempts. Request a new code.",
          { fieldErrors: { code: ["Incorrect code"] } },
        );
      case "locked":
        throw new AppError("RATE_LIMITED", "Too many wrong attempts. Request a new code.");
      default:
        throw new AppError("VALIDATION", "This code has expired. Request a new one.");
    }
  }

  // Single use: only one concurrent request can consume it.
  const consumed = await db.otpCode.updateMany({ where: { id: record.id, usedAt: null }, data: { usedAt: now } });
  if (consumed.count === 0) throw new AppError("VALIDATION", "This code was already used. Request a new one.");
  logger.info("otp.verified", { to: maskPhone(phone) });
}

/** Daily cleanup (cron): drops codes that expired more than a day ago. */
export async function deleteExpiredOtps(now: Date = new Date()): Promise<number> {
  const { count } = await db.otpCode.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 24 * 60 * 60_000) } } });
  return count;
}
