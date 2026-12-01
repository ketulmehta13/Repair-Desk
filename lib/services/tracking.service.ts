import "server-only";
import { cookies } from "next/headers";
import { deriveKey } from "@/lib/crypto/keys";
import { db } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { maskPhone } from "@/lib/integrations/whatsapp";
import type { JobStatus } from "@/lib/jobs/status";
import { payableAmountPaise } from "@/lib/jobs/transitions";
import {
  CUSTOMER_SESSION_TTL_SECONDS,
  signCustomerSession,
  verifyCustomerSession,
  type CustomerSession,
} from "@/lib/tracking/customer-session";
import { transitionJob } from "./job.service";
import { sendOtp, verifyOtp } from "./otp.service";
import { ensurePaymentLink } from "./payment.service";

// Tracking tokens are 24 random bytes in base64url (see job-admin.service).
const TOKEN_RE = /^[A-Za-z0-9_-]{32}$/;

/** Statuses where the customer has something to do, and therefore may verify by OTP. */
const CUSTOMER_ACTION_STATUSES: readonly JobStatus[] = ["QUOTE_SENT", "READY"];

async function findJobByToken(token: string) {
  if (!TOKEN_RE.test(token)) return null;
  return db.job.findUnique({
    where: { trackingToken: token },
    include: {
      customer: true,
      photos: { orderBy: { createdAt: "asc" }, select: { id: true, url: true, type: true } },
      events: { orderBy: { createdAt: "asc" }, select: { id: true, toStatus: true, createdAt: true } },
      payments: { where: { status: "PAID" }, orderBy: { paidAt: "asc" } },
    },
  });
}

const cookieName = (jobId: string) => `rd_cs_${jobId}`;

async function readSession(jobId: string): Promise<CustomerSession | null> {
  const value = (await cookies()).get(cookieName(jobId))?.value;
  const session = verifyCustomerSession(value, deriveKey("customer-session"));
  return session?.jobId === jobId ? session : null;
}

/**
 * Customer-safe view of a job. Deliberately excludes internal notes, staff names,
 * technician identity and payment gateway internals.
 */
export async function getTrackingView(token: string) {
  const job = await findJobByToken(token);
  if (!job) return null;
  const verified = Boolean(await readSession(job.id));
  const payable = payableAmountPaise(job);
  const paid = job.payments.reduce((s, p) => s + p.amountPaise, 0);

  return {
    token,
    shopName: serverEnv().SHOP_NAME,
    jobNumber: job.jobNumber,
    deviceType: job.deviceType,
    device: `${job.brand} ${job.model}`,
    problem: job.problemDescription,
    status: job.status,
    receivedAt: job.createdAt,
    expectedReadyAt: job.expectedReadyAt,
    customerFirstName: job.customer.name.split(/\s+/)[0] ?? job.customer.name,
    maskedPhone: maskPhone(job.customer.phone),
    diagnosis: ["QUOTE_SENT", "APPROVED", "REJECTED", "IN_REPAIR", "READY", "PAID", "DELIVERED", "RETURNED"].includes(job.status)
      ? job.diagnosisNotes
      : null,
    quoteAmountPaise: job.quoteAmountPaise,
    payablePaise: payable,
    paidPaise: paid,
    diagnosisFeePaise: job.diagnosisFeePaise,
    payments: job.payments.map((p) => ({ id: p.id, amountPaise: p.amountPaise, method: p.method, paidAt: p.paidAt, reference: p.razorpayPaymentId })),
    photos: job.photos,
    timeline: job.events.map((e) => ({ id: e.id, status: e.toStatus, at: e.createdAt })),
    verified,
    needsAction: CUSTOMER_ACTION_STATUSES.includes(job.status),
  };
}

export type TrackingView = NonNullable<Awaited<ReturnType<typeof getTrackingView>>>;

async function requireJob(token: string) {
  const job = await findJobByToken(token);
  if (!job) throw new AppError("NOT_FOUND", "This tracking link isn't valid.");
  return job;
}

export async function requestCustomerOtp(token: string) {
  const job = await requireJob(token);
  if (!CUSTOMER_ACTION_STATUSES.includes(job.status)) {
    throw new AppError("INVALID_TRANSITION", "There's nothing to confirm on this job right now.");
  }
  return sendOtp(job.customer.phone);
}

/** Verifies the code and drops a signed, httpOnly cookie scoped to this one job. */
export async function verifyCustomerOtp(token: string, code: string) {
  const job = await requireJob(token);
  await verifyOtp(job.customer.phone, code);
  const exp = Math.floor(Date.now() / 1000) + CUSTOMER_SESSION_TTL_SECONDS;
  (await cookies()).set(cookieName(job.id), signCustomerSession({ jobId: job.id, customerId: job.customerId, exp }, deriveKey("customer-session")), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: CUSTOMER_SESSION_TTL_SECONDS,
  });
}

async function requireVerifiedCustomer(token: string) {
  const job = await requireJob(token);
  const session = await readSession(job.id);
  if (!session || session.customerId !== job.customerId) {
    throw new AppError("UNAUTHENTICATED", "Please verify with the code we sent on WhatsApp first.");
  }
  return { job, session };
}

export async function decideQuote(token: string, decision: "APPROVED" | "REJECTED", note?: string) {
  const { job, session } = await requireVerifiedCustomer(token);
  return transitionJob(job.id, decision, { type: "CUSTOMER", customerId: session.customerId }, note ? { note } : {});
}

export async function startCustomerPayment(token: string): Promise<string> {
  const { job } = await requireVerifiedCustomer(token);
  const { url } = await ensurePaymentLink(job.id);
  return url;
}
