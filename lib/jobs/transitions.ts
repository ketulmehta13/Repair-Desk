// The job state machine as pure data + pure functions. No I/O here, so every
// allowed and forbidden transition can be unit tested exhaustively.
// Side effects (DB transaction, notifications) live in lib/services/job.service.ts,
// which is the only code allowed to change a job's status.

import type { ErrorCode } from "@/lib/errors";
import type { ActorType, JobStatus } from "@/lib/generated/prisma/enums";
import { JOB_STATUS_META } from "@/lib/jobs/status";

// ─── Actors ─────────────────────────────────────────────────────────────────

export type JobActor =
  | { type: "ADMIN"; userId: string }
  | { type: "TECHNICIAN"; userId: string }
  // Only constructed after the customer has passed OTP verification for this job.
  | { type: "CUSTOMER"; customerId: string }
  | { type: "SYSTEM"; source: "razorpay_webhook" | "cron" };

const ACTOR_LABEL: Record<ActorType, string> = {
  ADMIN: "An admin",
  TECHNICIAN: "A technician",
  CUSTOMER: "The customer",
  SYSTEM: "The system",
};

// ─── Rules (spec §4) ────────────────────────────────────────────────────────

export interface TransitionRule {
  from: JobStatus;
  to: JobStatus;
  actors: readonly ActorType[];
}

export const TRANSITION_RULES: readonly TransitionRule[] = [
  { from: "RECEIVED", to: "DIAGNOSED", actors: ["TECHNICIAN", "ADMIN"] },
  { from: "DIAGNOSED", to: "QUOTE_SENT", actors: ["TECHNICIAN", "ADMIN"] },
  { from: "QUOTE_SENT", to: "APPROVED", actors: ["CUSTOMER", "ADMIN"] },
  { from: "QUOTE_SENT", to: "REJECTED", actors: ["CUSTOMER", "ADMIN"] },
  { from: "APPROVED", to: "IN_REPAIR", actors: ["TECHNICIAN"] },
  { from: "IN_REPAIR", to: "READY", actors: ["TECHNICIAN"] },
  // ONLINE payments arrive only via the verified Razorpay webhook (SYSTEM); ADMIN records cash.
  { from: "READY", to: "PAID", actors: ["SYSTEM", "ADMIN"] },
  { from: "PAID", to: "DELIVERED", actors: ["ADMIN"] },
  { from: "REJECTED", to: "RETURNED", actors: ["ADMIN"] },
  { from: "RECEIVED", to: "CANCELLED", actors: ["ADMIN"] },
  { from: "DIAGNOSED", to: "CANCELLED", actors: ["ADMIN"] },
  { from: "QUOTE_SENT", to: "CANCELLED", actors: ["ADMIN"] },
];

export function findRule(from: JobStatus, to: JobStatus): TransitionRule | undefined {
  return TRANSITION_RULES.find((r) => r.from === from && r.to === to);
}

/** ₹10,00,000 upper bound guards against typos like an extra zero or two. */
export const MAX_AMOUNT_PAISE = 100_000_000;

// ─── Inputs and snapshots ───────────────────────────────────────────────────

/** The job fields the state machine needs to decide and to build the write. */
export interface TransitionJobSnapshot {
  id: string;
  jobNumber: string;
  status: JobStatus;
  technicianId: string | null;
  customerId: string;
  quoteAmountPaise: number | null;
  finalAmountPaise: number | null;
  hasAfterPhoto: boolean;
}

export interface TransitionInput {
  note?: string;
  diagnosisNotes?: string;
  quoteAmountPaise?: number;
  diagnosisFeePaise?: number;
  /** Required when SYSTEM marks a job PAID from a verified webhook. */
  payment?: { razorpayPaymentId: string; razorpayPaymentLinkId?: string };
}

// ─── Visibility ─────────────────────────────────────────────────────────────

/**
 * Technicians only see jobs assigned to them, customers only their own job.
 * Callers answer "not found" (not "forbidden") otherwise, so a technician
 * changing the id in the URL can't even learn that the job exists.
 */
export function canActorSeeJob(
  job: Pick<TransitionJobSnapshot, "technicianId" | "customerId">,
  actor: JobActor,
): boolean {
  switch (actor.type) {
    case "TECHNICIAN":
      return job.technicianId !== null && job.technicianId === actor.userId;
    case "CUSTOMER":
      return job.customerId === actor.customerId;
    case "ADMIN":
    case "SYSTEM":
      return true;
  }
}

// ─── Decision ───────────────────────────────────────────────────────────────

export type TransitionCheck = { ok: true; rule: TransitionRule } | { ok: false; code: ErrorCode; message: string };

const label = (s: JobStatus) => JOB_STATUS_META[s].label;
const fail = (code: ErrorCode, message: string): TransitionCheck => ({ ok: false, code, message });

/** Amount the customer owes once the repair is done. */
export function payableAmountPaise(
  job: Pick<TransitionJobSnapshot, "finalAmountPaise" | "quoteAmountPaise">,
): number | null {
  return job.finalAmountPaise ?? job.quoteAmountPaise;
}

export function checkTransition(
  job: TransitionJobSnapshot,
  to: JobStatus,
  actor: JobActor,
  input: TransitionInput = {},
): TransitionCheck {
  if (!canActorSeeJob(job, actor)) return fail("NOT_FOUND", "Job not found.");

  if (job.status === to) return fail("INVALID_TRANSITION", `This job is already ${label(to).toLowerCase()}.`);

  const rule = findRule(job.status, to);
  if (!rule) {
    return fail("INVALID_TRANSITION", `A job can't move from ${label(job.status)} to ${label(to)}.`);
  }
  if (!rule.actors.includes(actor.type)) {
    return fail("FORBIDDEN", `${ACTOR_LABEL[actor.type]} can't move a job to ${label(to)}.`);
  }

  switch (to) {
    case "QUOTE_SENT":
      if (input.quoteAmountPaise === undefined) return fail("VALIDATION", "A quote amount is required.");
      if (!isValidAmount(input.quoteAmountPaise, { allowZero: false })) {
        return fail("VALIDATION", "Quote amount must be a positive amount up to ₹10,00,000.");
      }
      break;
    case "READY":
      if (!job.hasAfterPhoto) return fail("VALIDATION", "Upload an after-repair photo before marking the job ready.");
      if (payableAmountPaise(job) === null) return fail("VALIDATION", "This job has no quoted amount to bill.");
      break;
    case "PAID":
      if (payableAmountPaise(job) === null) return fail("VALIDATION", "This job has no amount to collect.");
      if (actor.type === "SYSTEM" && !input.payment?.razorpayPaymentId) {
        return fail("VALIDATION", "A verified payment reference is required.");
      }
      if (actor.type === "ADMIN" && input.payment) {
        // Online payments must come through the signed webhook, never from a form.
        return fail("FORBIDDEN", "Online payments can only be confirmed by Razorpay.");
      }
      break;
    case "RETURNED":
      if (input.diagnosisFeePaise !== undefined && !isValidAmount(input.diagnosisFeePaise, { allowZero: true })) {
        return fail("VALIDATION", "Diagnosis fee must be between ₹0 and ₹10,00,000.");
      }
      break;
  }

  return { ok: true, rule };
}

function isValidAmount(paise: number, { allowZero }: { allowZero: boolean }): boolean {
  return Number.isSafeInteger(paise) && paise <= MAX_AMOUNT_PAISE && (allowZero ? paise >= 0 : paise > 0);
}

/** Target statuses this actor may move this job to right now (drives the UI action buttons). */
export function allowedTransitions(
  job: Pick<TransitionJobSnapshot, "status" | "technicianId" | "customerId">,
  actor: JobActor,
): JobStatus[] {
  if (!canActorSeeJob(job, actor)) return [];
  return TRANSITION_RULES.filter((r) => r.from === job.status && r.actors.includes(actor.type)).map((r) => r.to);
}

// ─── Write model ────────────────────────────────────────────────────────────

export interface JobUpdateData {
  diagnosisNotes?: string;
  quoteAmountPaise?: number;
  quoteSentAt?: Date;
  quoteReminderSentAt?: null;
  finalAmountPaise?: number;
  readyAt?: Date;
  pickupReminderSentAt?: null;
  deliveredAt?: Date;
  diagnosisFeePaise?: number;
}

export type PaymentWrite =
  | { kind: "cash"; amountPaise: number; paidAt: Date }
  | { kind: "online"; amountPaise: number; paidAt: Date; razorpayPaymentId: string; razorpayPaymentLinkId?: string };

export interface TransitionCommand {
  jobId: string;
  from: JobStatus;
  to: JobStatus;
  jobUpdate: JobUpdateData;
  event: {
    fromStatus: JobStatus;
    toStatus: JobStatus;
    actorType: ActorType;
    actorId: string | null;
    note: string | null;
  };
  audit: { actorId: string | null; action: string; entity: "Job"; entityId: string; metadata: Record<string, unknown> };
  payment?: PaymentWrite;
}

function actorId(actor: JobActor): string | null {
  switch (actor.type) {
    case "ADMIN":
    case "TECHNICIAN":
      return actor.userId;
    case "CUSTOMER":
      return actor.customerId;
    case "SYSTEM":
      return null;
  }
}

/** Builds the exact write for an already-checked transition. Pure; `now` is injected. */
export function buildTransitionCommand(
  job: TransitionJobSnapshot,
  to: JobStatus,
  actor: JobActor,
  input: TransitionInput,
  now: Date,
): TransitionCommand {
  const jobUpdate: JobUpdateData = {};
  let payment: PaymentWrite | undefined;

  if (input.diagnosisNotes !== undefined && (to === "DIAGNOSED" || to === "QUOTE_SENT")) {
    jobUpdate.diagnosisNotes = input.diagnosisNotes;
  }

  switch (to) {
    case "QUOTE_SENT":
      jobUpdate.quoteAmountPaise = input.quoteAmountPaise;
      jobUpdate.quoteSentAt = now;
      jobUpdate.quoteReminderSentAt = null; // a re-sent quote earns a fresh 48h reminder
      break;
    case "READY":
      jobUpdate.finalAmountPaise = payableAmountPaise(job)!;
      jobUpdate.readyAt = now;
      jobUpdate.pickupReminderSentAt = null;
      break;
    case "PAID": {
      const amountPaise = payableAmountPaise(job)!;
      payment =
        actor.type === "SYSTEM"
          ? { kind: "online", amountPaise, paidAt: now, ...input.payment! }
          : { kind: "cash", amountPaise, paidAt: now };
      break;
    }
    case "DELIVERED":
      jobUpdate.deliveredAt = now;
      break;
    case "RETURNED":
      if (input.diagnosisFeePaise !== undefined) jobUpdate.diagnosisFeePaise = input.diagnosisFeePaise;
      break;
  }

  const note = input.note?.trim() || null;
  const id = actorId(actor);

  return {
    jobId: job.id,
    from: job.status,
    to,
    jobUpdate,
    event: { fromStatus: job.status, toStatus: to, actorType: actor.type, actorId: id, note },
    audit: {
      // AuditLog.actorId references users, so only staff ids go there; others go in metadata.
      actorId: actor.type === "ADMIN" || actor.type === "TECHNICIAN" ? actor.userId : null,
      action: "job.status_changed",
      entity: "Job",
      entityId: job.id,
      metadata: {
        jobNumber: job.jobNumber,
        from: job.status,
        to,
        actorType: actor.type,
        ...(actor.type === "CUSTOMER" && { customerId: actor.customerId }),
        ...(actor.type === "SYSTEM" && { source: actor.source }),
        ...(jobUpdate.quoteAmountPaise !== undefined && { quoteAmountPaise: jobUpdate.quoteAmountPaise }),
        ...(payment && {
          paymentMethod: payment.kind === "cash" ? "CASH" : "ONLINE",
          amountPaise: payment.amountPaise,
        }),
        ...(note && { note }),
      },
    },
    ...(payment && { payment }),
  };
}
