import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({ serverEnv: () => ({}) }));

import { TwilioWhatsAppAdapter } from "@/lib/integrations/whatsapp";
import { isPaymentLinkPaid, razorpaySignature, verifyRazorpaySignature } from "@/lib/integrations/razorpay.core";
import { OTP_MAX_ATTEMPTS, OTP_TTL_MS, checkOtp, generateOtp, hashOtp, type OtpRecord } from "@/lib/otp/otp.core";
import { signCustomerSession, verifyCustomerSession } from "@/lib/tracking/customer-session";

const KEY = "k".repeat(64);
const PHONE = "9876543210";
const NOW = new Date("2026-12-01T10:00:00Z");

const record = (code: string, overrides: Partial<OtpRecord> = {}): OtpRecord => ({
  codeHash: hashOtp(PHONE, code, KEY),
  expiresAt: new Date(NOW.getTime() + OTP_TTL_MS),
  attempts: 0,
  usedAt: null,
  ...overrides,
});

describe("OTP", () => {
  it("generates 6-digit codes, including leading zeros", () => {
    for (let i = 0; i < 200; i++) expect(generateOtp()).toMatch(/^\d{6}$/);
  });

  it("never stores the code itself, and binds the hash to the phone and key", () => {
    const h = hashOtp(PHONE, "123456", KEY);
    expect(h).not.toContain("123456");
    expect(h).not.toBe(hashOtp("9123456780", "123456", KEY));
    expect(h).not.toBe(hashOtp(PHONE, "123456", "other-key"));
  });

  it("accepts the right code within 5 minutes", () => {
    expect(checkOtp(record("123456"), PHONE, "123456", KEY, NOW)).toEqual({ ok: true });
    expect(checkOtp(record("123456"), PHONE, " 123456 ", KEY, NOW)).toEqual({ ok: true });
  });

  it("expires exactly at 5 minutes", () => {
    const r = record("123456");
    expect(checkOtp(r, PHONE, "123456", KEY, new Date(NOW.getTime() + OTP_TTL_MS - 1)).ok).toBe(true);
    expect(checkOtp(r, PHONE, "123456", KEY, new Date(NOW.getTime() + OTP_TTL_MS))).toEqual({ ok: false, reason: "expired" });
  });

  it("counts down remaining attempts on a wrong code", () => {
    expect(checkOtp(record("123456"), PHONE, "000000", KEY, NOW)).toEqual({ ok: false, reason: "mismatch", attemptsLeft: 4 });
    expect(checkOtp(record("123456", { attempts: 4 }), PHONE, "000000", KEY, NOW)).toEqual({ ok: false, reason: "mismatch", attemptsLeft: 0 });
  });

  it("locks after 5 attempts — even the correct code is refused", () => {
    expect(checkOtp(record("123456", { attempts: OTP_MAX_ATTEMPTS }), PHONE, "123456", KEY, NOW)).toEqual({ ok: false, reason: "locked" });
  });

  it("is single-use", () => {
    expect(checkOtp(record("123456", { usedAt: NOW }), PHONE, "123456", KEY, NOW)).toEqual({ ok: false, reason: "used" });
  });

  it("rejects malformed input without throwing", () => {
    expect(checkOtp(record("123456"), PHONE, "12345", KEY, NOW).ok).toBe(false);
    expect(checkOtp(record("123456"), PHONE, "abcdef", KEY, NOW).ok).toBe(false);
  });
});

describe("customer session cookie", () => {
  const session = { jobId: "job-1", customerId: "cust-1", exp: Math.floor(NOW.getTime() / 1000) + 600 };

  it("round-trips a valid session", () => {
    expect(verifyCustomerSession(signCustomerSession(session, KEY), KEY, NOW)).toEqual(session);
  });

  it("rejects tampering, the wrong key, expiry and garbage", () => {
    const value = signCustomerSession(session, KEY);
    const [payload, mac] = value.split(".");
    const forged = Buffer.from(JSON.stringify({ ...session, jobId: "job-2" })).toString("base64url");
    expect(verifyCustomerSession(`${forged}.${mac}`, KEY, NOW)).toBeNull();
    expect(verifyCustomerSession(value, "another-key", NOW)).toBeNull();
    expect(verifyCustomerSession(value, KEY, new Date((session.exp + 1) * 1000))).toBeNull();
    expect(verifyCustomerSession(`${payload}`, KEY, NOW)).toBeNull();
    expect(verifyCustomerSession(undefined, KEY, NOW)).toBeNull();
  });
});

describe("Razorpay webhook signature", () => {
  const body = JSON.stringify({ event: "payment_link.paid", payload: {} });

  it("accepts the exact body signed with the secret", () => {
    expect(verifyRazorpaySignature(body, razorpaySignature(body, "whsec"), "whsec")).toBe(true);
  });

  it("rejects a modified body, a wrong secret, or a malformed/missing signature", () => {
    const sig = razorpaySignature(body, "whsec");
    expect(verifyRazorpaySignature(body.replace("paid", "PAID"), sig, "whsec")).toBe(false);
    expect(verifyRazorpaySignature(body, sig, "other")).toBe(false);
    expect(verifyRazorpaySignature(body, "not-hex", "whsec")).toBe(false);
    expect(verifyRazorpaySignature(body, null, "whsec")).toBe(false);
  });

  it("recognises payment_link.paid payloads", () => {
    const paid = {
      event: "payment_link.paid",
      payload: { payment_link: { entity: { id: "plink_1", amount: 100, status: "paid" } }, payment: { entity: { id: "pay_1", amount: 100, status: "captured" } } },
    };
    expect(isPaymentLinkPaid(paid)).toBe(true);
    expect(isPaymentLinkPaid({ ...paid, event: "payment.failed" })).toBe(false);
    expect(isPaymentLinkPaid({ event: "payment_link.paid", payload: {} })).toBe(false);
  });
});

describe("Twilio WhatsApp adapter", () => {
  it("sends a WhatsApp message to +91 with basic auth", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ sid: "SM123" }), { status: 201 }));
    const adapter = new TwilioWhatsAppAdapter("AC1", "token", "+14155238886", fetchMock);

    await expect(adapter.send({ toPhone: PHONE, body: "Hello" })).resolves.toEqual({ id: "SM123" });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://api.twilio.com/2010-04-01/Accounts/AC1/Messages.json");
    const form = new URLSearchParams(init!.body as URLSearchParams);
    expect(form.get("To")).toBe("whatsapp:+919876543210");
    expect(form.get("From")).toBe("whatsapp:+14155238886");
    expect((init!.headers as Record<string, string>).Authorization).toBe(`Basic ${Buffer.from("AC1:token").toString("base64")}`);
  });

  it("surfaces Twilio errors (for the Notification log)", async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ code: 63016, message: "Outside session window" }), { status: 400 }));
    await expect(new TwilioWhatsAppAdapter("AC1", "t", "whatsapp:+1", fetchMock).send({ toPhone: PHONE, body: "x" })).rejects.toThrow(
      /63016.*Outside session window/,
    );
  });
});
