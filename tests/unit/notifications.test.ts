import { beforeEach, describe, expect, it, vi } from "vitest";

const findUnique = vi.fn();
const createNotification = vi.fn();
vi.mock("@/lib/db", () => ({
  db: {
    job: { findUnique: (...a: unknown[]) => findUnique(...a) },
    notification: { create: (...a: unknown[]) => createNotification(...a) },
  },
}));
vi.mock("@/lib/env", () => ({
  serverEnv: () => ({ SHOP_NAME: "FixIt Mobiles", APP_URL: "https://shop.test/" }),
}));

import { maskPhone, type WhatsAppAdapter } from "@/lib/integrations/whatsapp";
import { renderJobStatusMessage, trackingUrl, type TemplateContext } from "@/lib/notifications/templates";
import { createJobNotifier } from "@/lib/services/notification.service";

const CONTEXT: TemplateContext = {
  shopName: "FixIt Mobiles",
  customerName: "Aarav Sharma",
  jobNumber: "RD-1042",
  device: "Apple iPhone 13",
  trackingUrl: "https://shop.test/track/abc",
  amountPaise: 249_900,
};

describe("message templates", () => {
  it("sends the tracking link on RECEIVED", () => {
    const msg = renderJobStatusMessage("RECEIVED", CONTEXT)!;
    expect(msg.template).toBe("job_received");
    expect(msg.body).toBe(
      "Hi Aarav, FixIt Mobiles has received your Apple iPhone 13 (job RD-1042). Track the repair here: https://shop.test/track/abc",
    );
  });

  it("includes the formatted amount in the quote and ready messages", () => {
    expect(renderJobStatusMessage("QUOTE_SENT", CONTEXT)!.body).toContain("₹2,499");
    expect(renderJobStatusMessage("READY", CONTEXT)!.body).toContain("Amount due: ₹2,499.");
  });

  it.each(["RECEIVED", "QUOTE_SENT", "READY", "PAID", "DELIVERED"] as const)("notifies on %s", (status) => {
    expect(renderJobStatusMessage(status, CONTEXT)).not.toBeNull();
  });

  it.each(["DIAGNOSED", "APPROVED", "IN_REPAIR", "REJECTED", "RETURNED", "CANCELLED"] as const)(
    "stays quiet on %s",
    (status) => {
      expect(renderJobStatusMessage(status, CONTEXT)).toBeNull();
    },
  );

  it("builds tracking URLs without double slashes", () => {
    expect(trackingUrl("https://shop.test/", "tok_1")).toBe("https://shop.test/track/tok_1");
  });

  it("masks phone numbers for logs", () => {
    expect(maskPhone("9876543210")).toBe("98******10");
  });
});

describe("job notifier", () => {
  const JOB = {
    jobNumber: "RD-1042",
    brand: "Apple",
    model: "iPhone 13",
    trackingToken: "tok_1",
    quoteAmountPaise: 249_900,
    finalAmountPaise: null,
    customer: { name: "Aarav Sharma", phone: "9876543210" },
  };
  let send: ReturnType<typeof vi.fn<WhatsAppAdapter["send"]>>;
  const adapter = (): WhatsAppAdapter => ({ name: "test", send });

  beforeEach(() => {
    findUnique.mockReset().mockResolvedValue(JOB);
    createNotification.mockReset().mockResolvedValue({});
    send = vi.fn<WhatsAppAdapter["send"]>().mockResolvedValue({ id: "msg_1" });
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  it("sends the message and records it as SENT", async () => {
    await createJobNotifier({ adapter }).jobStatusChanged("j1", "QUOTE_SENT");
    expect(send).toHaveBeenCalledWith({
      toPhone: "9876543210",
      body: expect.stringContaining("https://shop.test/track/tok_1"),
    });
    expect(createNotification).toHaveBeenCalledWith({
      data: { jobId: "j1", template: "job_quote_sent", status: "SENT" },
    });
  });

  it("records a FAILED notification and resolves when sending fails", async () => {
    send.mockRejectedValueOnce(new Error("Twilio 503"));
    await expect(createJobNotifier({ adapter }).jobStatusChanged("j1", "READY")).resolves.toBeUndefined();
    expect(createNotification).toHaveBeenCalledWith({
      data: { jobId: "j1", template: "job_ready", status: "FAILED", error: "Twilio 503" },
    });
  });

  it("resolves even if recording the failure also fails", async () => {
    send.mockRejectedValueOnce(new Error("Twilio 503"));
    createNotification.mockRejectedValueOnce(new Error("DB down"));
    await expect(createJobNotifier({ adapter }).jobStatusChanged("j1", "READY")).resolves.toBeUndefined();
  });

  it("does nothing for statuses without a template", async () => {
    await createJobNotifier({ adapter }).jobStatusChanged("j1", "IN_REPAIR");
    expect(send).not.toHaveBeenCalled();
    expect(createNotification).not.toHaveBeenCalled();
  });
});
