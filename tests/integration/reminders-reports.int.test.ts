import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const send = vi.hoisted(() => vi.fn<(message: { toPhone: string; body: string }) => Promise<{ id: string }>>(async () => ({ id: "msg" })));
vi.mock("@/lib/integrations/whatsapp", () => ({ whatsapp: () => ({ name: "mock", send }) }));
vi.mock("@/lib/db", async () => {
  const { createTestClient } = await import("./test-db");
  return { db: createTestClient() };
});

import { db } from "@/lib/db";
import { sendPickupReminders, sendQuoteReminders } from "@/lib/services/reminder.service";
import { parseReportRange, revenueReport } from "@/lib/services/report.service";
import { resetDatabase } from "./test-db";

const NOW = new Date("2026-12-01T06:30:00Z");
const HOUR = 3_600_000;
let seq = 0;

async function job(data: Record<string, unknown>) {
  seq += 1;
  const customer = await db.customer.create({ data: { name: `Cust ${seq}`, phone: `97000${String(seq).padStart(5, "0")}` } });
  return db.job.create({
    data: {
      jobNumber: `RD-R${seq}`,
      customerId: customer.id,
      deviceType: "PHONE",
      brand: "Samsung",
      model: "S23",
      problemDescription: "x",
      trackingToken: `rem${seq}`.padEnd(32, "z"),
      status: "RECEIVED",
      ...data,
    },
  });
}

afterAll(async () => {
  await db.$disconnect();
});

beforeEach(async () => {
  await resetDatabase(db);
  send.mockClear();
  send.mockImplementation(async () => ({ id: "msg" }));
});

describe("quote reminders", () => {
  it("reminds only quotes unanswered for 48h+, exactly once", async () => {
    const due = await job({ status: "QUOTE_SENT", quoteAmountPaise: 150_000, quoteSentAt: new Date(NOW.getTime() - 49 * HOUR) });
    await job({ status: "QUOTE_SENT", quoteAmountPaise: 150_000, quoteSentAt: new Date(NOW.getTime() - 47 * HOUR) }); // too recent
    await job({ status: "APPROVED", quoteSentAt: new Date(NOW.getTime() - 72 * HOUR) }); // already answered

    expect(await sendQuoteReminders(NOW)).toMatchObject({ due: 1, sent: 1, failed: 0 });
    expect(send).toHaveBeenCalledOnce();
    expect(send.mock.calls[0]![0]).toMatchObject({ body: expect.stringContaining("₹1,500") });
    expect((await db.job.findUniqueOrThrow({ where: { id: due.id } })).quoteReminderSentAt).toEqual(NOW);

    // Running again tomorrow reminds the quote that has *now* passed 48h, but never
    // messages the first customer a second time.
    expect(await sendQuoteReminders(new Date(NOW.getTime() + 24 * HOUR))).toMatchObject({ due: 1, sent: 1 });
    expect(await db.notification.count({ where: { jobId: due.id, template: "quote_reminder", status: "SENT" } })).toBe(1);
  });

  it("never double-sends when two cron runs overlap", async () => {
    await job({ status: "QUOTE_SENT", quoteSentAt: new Date(NOW.getTime() - 50 * HOUR) });
    const [a, b] = await Promise.all([sendQuoteReminders(NOW), sendQuoteReminders(NOW)]);
    expect(a.sent + b.sent).toBe(1);
    expect(send).toHaveBeenCalledOnce();
  });

  it("releases the claim when sending fails, so the next run retries", async () => {
    const j = await job({ status: "QUOTE_SENT", quoteSentAt: new Date(NOW.getTime() - 50 * HOUR) });
    send.mockRejectedValueOnce(new Error("Twilio down"));

    expect(await sendQuoteReminders(NOW)).toMatchObject({ sent: 0, failed: 1 });
    expect((await db.job.findUniqueOrThrow({ where: { id: j.id } })).quoteReminderSentAt).toBeNull();
    expect(await db.notification.count({ where: { jobId: j.id, status: "FAILED" } })).toBe(1);

    expect(await sendQuoteReminders(NOW)).toMatchObject({ sent: 1 });
  });
});

describe("pickup reminders", () => {
  it("reminds devices ready (or paid) but uncollected for 7+ days", async () => {
    await job({ status: "READY", readyAt: new Date(NOW.getTime() - 8 * 24 * HOUR) });
    await job({ status: "PAID", readyAt: new Date(NOW.getTime() - 10 * 24 * HOUR) });
    await job({ status: "READY", readyAt: new Date(NOW.getTime() - 3 * 24 * HOUR) }); // too recent
    await job({ status: "DELIVERED", readyAt: new Date(NOW.getTime() - 20 * 24 * HOUR) }); // collected

    expect(await sendPickupReminders(NOW)).toMatchObject({ due: 2, sent: 2 });
    expect(await sendPickupReminders(NOW)).toMatchObject({ due: 0 });
  });
});

describe("revenue report", () => {
  it("splits by IST day and payment method", async () => {
    const j = await job({ status: "DELIVERED" });
    await db.payment.createMany({
      data: [
        // 30 Nov 23:30 IST — must count on the 30th, not 1 Dec (UTC would say 30 Nov 18:00).
        { jobId: j.id, amountPaise: 100_000, method: "CASH", status: "PAID", paidAt: new Date("2026-11-30T18:00:00Z") },
        // 1 Dec 00:30 IST — counts on 1 Dec even though it's still 30 Nov in UTC.
        { jobId: j.id, amountPaise: 50_000, method: "ONLINE", status: "PAID", paidAt: new Date("2026-11-30T19:00:00Z") },
        { jobId: j.id, amountPaise: 99_999, method: "ONLINE", status: "CREATED", paidAt: null }, // not paid
      ],
    });

    const { rows, totals } = await revenueReport(parseReportRange({ from: "2026-11-30", to: "2026-12-01" }, NOW));
    expect(rows).toEqual([
      { day: "2026-11-30", cash: 100_000, online: 0, count: 1, total: 100_000 },
      { day: "2026-12-01", cash: 0, online: 50_000, count: 1, total: 50_000 },
    ]);
    expect(totals).toEqual({ cash: 100_000, online: 50_000, total: 150_000, count: 2 });
  });
});
