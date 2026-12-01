import { readFileSync, rmSync } from "node:fs";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

// The mock WhatsApp adapter writes here, so tests can read the OTP the "customer" received.
const OUTBOX = vi.hoisted(() => {
  const file = `${process.env.TEMP ?? process.env.TMPDIR ?? "/tmp"}/repairdesk-outbox-${process.pid}.jsonl`;
  process.env.WHATSAPP_MOCK_OUTBOX = file;
  // Force mock integrations regardless of the developer's .env.
  for (const k of ["TWILIO_ACCOUNT_SID", "RAZORPAY_KEY_ID", "UPSTASH_REDIS_REST_URL"]) process.env[k] = "";
  return file;
});

vi.mock("@/lib/db", async () => {
  const { createTestClient } = await import("./test-db");
  return { db: createTestClient() };
});
vi.mock("@/lib/defer", () => ({ deferAfterResponse: vi.fn() }));

import { db } from "@/lib/db";
import { paymentGateway } from "@/lib/integrations/razorpay";
import { razorpaySignature } from "@/lib/integrations/razorpay.core";
import { sendOtp, verifyOtp } from "@/lib/services/otp.service";
import { ensurePaymentLink } from "@/lib/services/payment.service";
import { handleRazorpayWebhook } from "@/lib/services/razorpay-webhook.service";
import { resetDatabase } from "./test-db";

let seq = 0;
async function readyJob(amountPaise = 249_900, phone = "9876543210") {
  seq += 1;
  const customer = await db.customer.upsert({ where: { phone }, create: { name: "Aarav Sharma", phone }, update: {} });
  return db.job.create({
    data: {
      jobNumber: `RD-P${seq}`,
      customerId: customer.id,
      deviceType: "PHONE",
      brand: "Apple",
      model: "iPhone 13",
      problemDescription: "Screen",
      status: "READY",
      quoteAmountPaise: amountPaise,
      finalAmountPaise: amountPaise,
      trackingToken: `tok${seq}`.padEnd(32, "x"),
    },
  });
}

function paidEvent(linkId: string, amount: number, paymentId = `pay_${Math.random().toString(36).slice(2, 10)}`) {
  return JSON.stringify({
    event: "payment_link.paid",
    payload: {
      payment_link: { entity: { id: linkId, amount, status: "paid" } },
      payment: { entity: { id: paymentId, amount, status: "captured" } },
    },
  });
}
const sign = (body: string) => razorpaySignature(body, paymentGateway().webhookSecret()!);

afterAll(async () => {
  rmSync(OUTBOX, { force: true });
  await db.$disconnect();
});

beforeEach(async () => {
  await resetDatabase(db);
  rmSync(OUTBOX, { force: true });
});

describe("payment links", () => {
  it("creates one link for a READY job and reuses it", async () => {
    const job = await readyJob();
    const first = await ensurePaymentLink(job.id);
    const second = await ensurePaymentLink(job.id);

    expect(first.linkId).toMatch(/^plink_mock_/);
    expect(second).toEqual(first);
    expect(await db.payment.count({ where: { jobId: job.id } })).toBe(1);
  });

  it("creates only one link even when two requests race", async () => {
    const job = await readyJob();
    const [a, b] = await Promise.all([ensurePaymentLink(job.id), ensurePaymentLink(job.id)]);
    expect(a.linkId).toBe(b.linkId);
    expect(await db.payment.count({ where: { jobId: job.id } })).toBe(1);
  });

  it("refuses jobs that aren't waiting for payment", async () => {
    const job = await readyJob();
    await db.job.update({ where: { id: job.id }, data: { status: "IN_REPAIR" } });
    await expect(ensurePaymentLink(job.id)).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
  });
});

describe("Razorpay webhook", () => {
  it("rejects a bad signature and changes nothing", async () => {
    const job = await readyJob();
    const { linkId } = await ensurePaymentLink(job.id);
    const body = paidEvent(linkId, 249_900);

    const outcome = await handleRazorpayWebhook(body, "0".repeat(64), "evt_1");

    expect(outcome).toEqual({ status: "invalid_signature", httpStatus: 401 });
    expect((await db.job.findUniqueOrThrow({ where: { id: job.id } })).status).toBe("READY");
    expect(await db.webhookEvent.count()).toBe(0);
  });

  it("marks the job PAID and settles the link on a valid event", async () => {
    const job = await readyJob();
    const { linkId } = await ensurePaymentLink(job.id);
    const body = paidEvent(linkId, 249_900, "pay_ABC");

    const outcome = await handleRazorpayWebhook(body, sign(body), "evt_ok");

    expect(outcome).toMatchObject({ status: "processed", jobId: job.id });
    expect((await db.job.findUniqueOrThrow({ where: { id: job.id } })).status).toBe("PAID");
    expect(await db.payment.findFirstOrThrow({ where: { jobId: job.id } })).toMatchObject({
      status: "PAID",
      razorpayPaymentId: "pay_ABC",
    });
    const event = await db.jobEvent.findFirstOrThrow({ where: { jobId: job.id, toStatus: "PAID" } });
    expect(event.actorType).toBe("SYSTEM");
  });

  it("processes a duplicate delivery only once", async () => {
    const job = await readyJob();
    const { linkId } = await ensurePaymentLink(job.id);
    const body = paidEvent(linkId, 249_900, "pay_DUP");

    const outcomes = await Promise.all([1, 2, 3].map(() => handleRazorpayWebhook(body, sign(body), "evt_dup")));

    expect(outcomes.filter((o) => o.status === "processed")).toHaveLength(1);
    expect(outcomes.filter((o) => o.status === "duplicate")).toHaveLength(2);
    expect(await db.jobEvent.count({ where: { jobId: job.id, toStatus: "PAID" } })).toBe(1);
    expect(await db.webhookEvent.count()).toBe(1);
  });

  it("ignores a payment for the wrong amount", async () => {
    const job = await readyJob(249_900);
    const { linkId } = await ensurePaymentLink(job.id);
    const body = paidEvent(linkId, 100);

    expect(await handleRazorpayWebhook(body, sign(body), "evt_amt")).toMatchObject({ status: "ignored", reason: "amount mismatch" });
    expect((await db.job.findUniqueOrThrow({ where: { id: job.id } })).status).toBe("READY");
  });

  it("ignores events for unknown links and unrelated event types", async () => {
    const unknown = paidEvent("plink_nope", 100);
    expect(await handleRazorpayWebhook(unknown, sign(unknown), "evt_u")).toMatchObject({ status: "ignored" });
    const other = JSON.stringify({ event: "payment.failed", payload: {} });
    expect(await handleRazorpayWebhook(other, sign(other), "evt_o")).toMatchObject({ status: "ignored" });
  });
});

describe("OTP", () => {
  // A fresh phone per test: the send rate limit (3 per 10 min per phone) is real and
  // persists across tests in the in-memory limiter.
  let phoneSeq = 0;
  let PHONE = "";
  beforeEach(() => {
    phoneSeq += 1;
    PHONE = `98000${String(phoneSeq).padStart(5, "0")}`;
  });
  const lastCode = () => {
    const lines = readFileSync(OUTBOX, "utf8").trim().split("\n");
    return JSON.parse(lines.at(-1)!).body.match(/\b(\d{6})\b/)[1] as string;
  };

  it("sends a code on WhatsApp and stores only its hash", async () => {
    await sendOtp(PHONE);
    const code = lastCode();
    const row = await db.otpCode.findFirstOrThrow({ where: { phone: PHONE } });
    expect(row.codeHash).not.toContain(code);
    expect(row.expiresAt.getTime() - row.createdAt.getTime()).toBeGreaterThan(4.9 * 60_000);
    expect(row.expiresAt.getTime() - row.createdAt.getTime()).toBeLessThanOrEqual(5 * 60_000 + 1000);
  });

  it("verifies the right code once", async () => {
    await sendOtp(PHONE);
    const code = lastCode();
    await expect(verifyOtp(PHONE, code)).resolves.toBeUndefined();
    await expect(verifyOtp(PHONE, code)).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("locks after 5 wrong attempts, even for the right code", async () => {
    await sendOtp(PHONE);
    const code = lastCode();
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++) await expect(verifyOtp(PHONE, wrong)).rejects.toBeDefined();
    await expect(verifyOtp(PHONE, code)).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("can't be brute-forced with parallel guesses", async () => {
    await sendOtp(PHONE);
    await Promise.allSettled(Array.from({ length: 20 }, () => verifyOtp(PHONE, "999999")));
    const row = await db.otpCode.findFirstOrThrow({ where: { phone: PHONE } });
    expect(row.attempts).toBe(5); // never more than the limit, however many arrive at once
  });

  it("only the newest code works", async () => {
    await sendOtp(PHONE);
    const first = lastCode();
    await sendOtp(PHONE);
    const second = lastCode();
    if (first !== second) await expect(verifyOtp(PHONE, first)).rejects.toBeDefined();
    await expect(verifyOtp(PHONE, second)).resolves.toBeUndefined();
  });

  it("rate-limits sending to 3 codes per 10 minutes per phone", async () => {
    const phone = "9000000001";
    for (let i = 0; i < 3; i++) await sendOtp(phone);
    await expect(sendOtp(phone)).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });
});
