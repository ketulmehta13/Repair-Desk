import "dotenv/config";
import { tmpdir } from "node:os";
import path from "node:path";

// Shared settings for the Playwright run. The app under test is a production build
// on its own port, pointed at its own *_e2e database (never your dev data).

export const E2E_PORT = Number(process.env.E2E_PORT ?? 3100);
export const E2E_BASE_URL = `http://localhost:${E2E_PORT}`;
export const OUTBOX_FILE = path.join(tmpdir(), "repairdesk-e2e-whatsapp.jsonl");

export function e2eDatabaseUrl(): string {
  const explicit = process.env.E2E_DATABASE_URL;
  const base = explicit ?? process.env.DATABASE_URL;
  if (!base) throw new Error("Set E2E_DATABASE_URL (or DATABASE_URL) to run E2E tests.");
  const url = new URL(base);
  if (!explicit) url.pathname = `${url.pathname.replace(/\/+$/, "")}_e2e`;
  // The seed wipes every table, so refuse anything that isn't clearly an E2E database.
  if (!/^[a-z0-9_]+_e2e$/.test(url.pathname.slice(1))) {
    throw new Error(`Refusing to run E2E against "${url.pathname.slice(1)}" (name must end in _e2e).`);
  }
  return url.toString();
}

/** Environment for the server under test: all integrations forced to their mocks. */
export function serverEnvForE2E(): Record<string, string> {
  return {
    DATABASE_URL: e2eDatabaseUrl(),
    DIRECT_DATABASE_URL: "",
    APP_URL: E2E_BASE_URL,
    AUTH_SECRET: process.env.AUTH_SECRET || "e2e-secret-e2e-secret-e2e-secret",
    AUTH_TRUST_HOST: "true",
    CRON_SECRET: "e2e-cron-secret",
    SHOP_NAME: "RepairDesk E2E",
    WHATSAPP_MOCK_OUTBOX: OUTBOX_FILE,
    TWILIO_ACCOUNT_SID: "",
    TWILIO_AUTH_TOKEN: "",
    RAZORPAY_KEY_ID: "",
    RAZORPAY_KEY_SECRET: "",
    RAZORPAY_WEBHOOK_SECRET: "",
    CLOUDINARY_CLOUD_NAME: "",
    UPSTASH_REDIS_REST_URL: "",
    UPSTASH_REDIS_REST_TOKEN: "",
  };
}
