import "server-only";
import { randomBytes } from "node:crypto";
import { deriveKey } from "@/lib/crypto/keys";
import { serverEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

export interface PaymentLinkRequest {
  amountPaise: number;
  /** Our job id, echoed back by Razorpay in webhooks. */
  referenceId: string;
  description: string;
  customer: { name: string; phone: string; email?: string | null };
  callbackUrl: string;
}

export interface PaymentGateway {
  readonly name: "razorpay" | "mock";
  createPaymentLink(req: PaymentLinkRequest): Promise<{ id: string; shortUrl: string }>;
  /** Secret used to verify webhook signatures; null if not configured. */
  webhookSecret(): string | null;
}

/** Razorpay Payment Links API (test or live, depending on the keys). */
class RazorpayGateway implements PaymentGateway {
  readonly name = "razorpay";
  constructor(
    private readonly keyId: string,
    private readonly keySecret: string,
    private readonly secret: string | undefined,
  ) {}

  async createPaymentLink(req: PaymentLinkRequest) {
    const res = await fetch("https://api.razorpay.com/v1/payment_links", {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString("base64")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        amount: req.amountPaise,
        currency: "INR",
        accept_partial: false,
        reference_id: req.referenceId,
        description: req.description.slice(0, 2048),
        customer: { name: req.customer.name, contact: `+91${req.customer.phone}`, ...(req.customer.email && { email: req.customer.email }) },
        // We notify on WhatsApp ourselves; avoid duplicate SMS/emails from Razorpay.
        notify: { sms: false, email: false },
        reminder_enable: false,
        callback_url: req.callbackUrl,
        callback_method: "get",
      }),
      signal: AbortSignal.timeout(15_000),
    });
    const json = (await res.json().catch(() => ({}))) as { id?: string; short_url?: string; error?: { description?: string } };
    if (!res.ok || !json.id || !json.short_url) {
      throw new Error(`Razorpay ${res.status}: ${json.error?.description ?? "could not create payment link"}`);
    }
    logger.info("razorpay.link.created", { linkId: json.id, referenceId: req.referenceId });
    return { id: json.id, shortUrl: json.short_url };
  }

  webhookSecret() {
    return this.secret ?? null;
  }
}

/**
 * Local stand-in: "pays" through /pay/mock/[linkId], which sends a webhook signed with a
 * derived secret through the SAME verification path as real Razorpay webhooks.
 */
class MockGateway implements PaymentGateway {
  readonly name = "mock";

  async createPaymentLink(req: PaymentLinkRequest) {
    const id = `plink_mock_${randomBytes(8).toString("hex")}`;
    logger.info("razorpay.mock.link_created", { linkId: id, referenceId: req.referenceId, amountPaise: req.amountPaise });
    return { id, shortUrl: `${serverEnv().APP_URL.replace(/\/+$/, "")}/pay/mock/${id}` };
  }

  webhookSecret() {
    return deriveKey("mock-razorpay-webhook");
  }
}

let instance: PaymentGateway | undefined;

export function paymentGateway(): PaymentGateway {
  if (instance) return instance;
  const env = serverEnv();
  if (env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET) {
    if (!env.RAZORPAY_WEBHOOK_SECRET) logger.error("razorpay: RAZORPAY_WEBHOOK_SECRET is not set; webhooks will be rejected");
    instance = new RazorpayGateway(env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET, env.RAZORPAY_WEBHOOK_SECRET);
  } else {
    logger.warn("razorpay: keys not configured, using the mock payment gateway");
    instance = new MockGateway();
  }
  return instance;
}
