import "server-only";
import { logger } from "@/lib/logger";

export interface WhatsAppMessage {
  /** 10-digit Indian mobile number. The adapter adds the +91 country code. */
  toPhone: string;
  body: string;
}

export interface WhatsAppAdapter {
  readonly name: string;
  send(message: WhatsAppMessage): Promise<{ id: string }>;
}

/** Logs instead of sending. Used whenever Twilio keys are absent (local dev, tests, CI). */
export class MockWhatsAppAdapter implements WhatsAppAdapter {
  readonly name = "mock";
  async send(message: WhatsAppMessage) {
    const id = `mock_${Date.now().toString(36)}`;
    logger.info("whatsapp.mock.sent", { id, to: maskPhone(message.toPhone), body: message.body });
    return { id };
  }
}

export function maskPhone(phone: string): string {
  return phone.length === 10 ? `${phone.slice(0, 2)}******${phone.slice(-2)}` : "**********";
}

let instance: WhatsAppAdapter | undefined;

// Phase 6 swaps in the Twilio adapter here when TWILIO_* keys are configured.
export function whatsapp(): WhatsAppAdapter {
  instance ??= new MockWhatsAppAdapter();
  return instance;
}
