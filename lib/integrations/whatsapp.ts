import "server-only";
import { appendFile } from "node:fs/promises";
import { serverEnv } from "@/lib/env";
import { logger } from "@/lib/logger";

export interface WhatsAppMessage {
  /** 10-digit Indian mobile number. The adapter adds the +91 country code. */
  toPhone: string;
  body: string;
}

export interface WhatsAppAdapter {
  readonly name: "twilio" | "mock";
  send(message: WhatsAppMessage): Promise<{ id: string }>;
}

export function maskPhone(phone: string): string {
  return phone.length === 10 ? `${phone.slice(0, 2)}******${phone.slice(-2)}` : "**********";
}

/** Logs instead of sending. Used whenever Twilio keys are absent (local dev, tests, CI). */
export class MockWhatsAppAdapter implements WhatsAppAdapter {
  readonly name = "mock";
  constructor(private readonly outboxFile?: string) {}

  async send(message: WhatsAppMessage) {
    const id = `mock_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    logger.info("whatsapp.mock.sent", { id, to: maskPhone(message.toPhone), body: message.body });
    if (this.outboxFile) {
      // One JSON line per message: lets end-to-end tests read what the "customer" received.
      await appendFile(this.outboxFile, `${JSON.stringify({ id, to: message.toPhone, body: message.body, at: new Date().toISOString() })}\n`);
    }
    return { id };
  }
}

/** Sends via Twilio's REST API (WhatsApp sandbox or approved sender). No SDK needed. */
export class TwilioWhatsAppAdapter implements WhatsAppAdapter {
  readonly name = "twilio";
  constructor(
    private readonly accountSid: string,
    private readonly authToken: string,
    private readonly from: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async send({ toPhone, body }: WhatsAppMessage) {
    if (!/^\d{10}$/.test(toPhone)) throw new Error("Invalid phone number");
    const res = await this.fetchImpl(`https://api.twilio.com/2010-04-01/Accounts/${this.accountSid}/Messages.json`, {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${this.accountSid}:${this.authToken}`).toString("base64")}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        To: `whatsapp:+91${toPhone}`,
        From: this.from.startsWith("whatsapp:") ? this.from : `whatsapp:${this.from}`,
        Body: body,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => ({}))) as { sid?: string; message?: string; code?: number };
    if (!res.ok || !json.sid) {
      // Twilio error messages don't contain secrets; surface them for the Notification log.
      throw new Error(`Twilio ${res.status}${json.code ? ` (${json.code})` : ""}: ${json.message ?? "send failed"}`);
    }
    logger.info("whatsapp.twilio.sent", { sid: json.sid, to: maskPhone(toPhone) });
    return { id: json.sid };
  }
}

let instance: WhatsAppAdapter | undefined;

export function whatsapp(): WhatsAppAdapter {
  if (instance) return instance;
  const env = serverEnv();
  if (env.TWILIO_ACCOUNT_SID && env.TWILIO_AUTH_TOKEN && env.TWILIO_WHATSAPP_FROM) {
    instance = new TwilioWhatsAppAdapter(env.TWILIO_ACCOUNT_SID, env.TWILIO_AUTH_TOKEN, env.TWILIO_WHATSAPP_FROM);
  } else {
    logger.warn("whatsapp: Twilio not configured, messages are logged to the console instead");
    instance = new MockWhatsAppAdapter(env.WHATSAPP_MOCK_OUTBOX);
  }
  return instance;
}
