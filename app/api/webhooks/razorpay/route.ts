import { NextResponse } from "next/server";
import { logger } from "@/lib/logger";
import { handleRazorpayWebhook } from "@/lib/services/razorpay-webhook.service";

// Razorpay → us. The signature covers the exact bytes Razorpay sent, so the body must be
// read raw with req.text() (never JSON-parsed and re-serialised) before verification.
export async function POST(req: Request) {
  const rawBody = await req.text();
  try {
    const outcome = await handleRazorpayWebhook(rawBody, req.headers.get("x-razorpay-signature"), req.headers.get("x-razorpay-event-id"));
    return NextResponse.json({ status: outcome.status }, { status: outcome.httpStatus });
  } catch (error) {
    logger.error("webhook.razorpay.unhandled", { error });
    // 5xx tells Razorpay to retry later; the event record was rolled back so the retry is processed.
    return NextResponse.json({ status: "error" }, { status: 500 });
  }
}
