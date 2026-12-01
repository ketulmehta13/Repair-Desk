import { describe, expect, it } from "vitest";
import { JobStatus, type ActorType } from "@/lib/generated/prisma/enums";
import {
  TRANSITION_RULES,
  allowedTransitions,
  buildTransitionCommand,
  checkTransition,
  type JobActor,
  type TransitionInput,
  type TransitionJobSnapshot,
} from "@/lib/jobs/transitions";

// Written independently from spec §4 — deliberately NOT derived from TRANSITION_RULES,
// so an accidental rule change in the implementation fails this suite.
const SPEC: Record<string, ActorType[]> = {
  "RECEIVED>DIAGNOSED": ["TECHNICIAN", "ADMIN"],
  "DIAGNOSED>QUOTE_SENT": ["TECHNICIAN", "ADMIN"],
  "QUOTE_SENT>APPROVED": ["CUSTOMER", "ADMIN"],
  "QUOTE_SENT>REJECTED": ["CUSTOMER", "ADMIN"],
  "APPROVED>IN_REPAIR": ["TECHNICIAN"],
  "IN_REPAIR>READY": ["TECHNICIAN"],
  "READY>PAID": ["SYSTEM", "ADMIN"],
  "PAID>DELIVERED": ["ADMIN"],
  "REJECTED>RETURNED": ["ADMIN"],
  "RECEIVED>CANCELLED": ["ADMIN"],
  "DIAGNOSED>CANCELLED": ["ADMIN"],
  "QUOTE_SENT>CANCELLED": ["ADMIN"],
};

const STATUSES = Object.values(JobStatus);
const ACTOR_TYPES: ActorType[] = ["ADMIN", "TECHNICIAN", "CUSTOMER", "SYSTEM"];
const TECH_ID = "tech-1";
const OTHER_TECH_ID = "tech-2";
const CUSTOMER_ID = "cust-1";
const NOW = new Date("2026-12-01T10:00:00Z");

function job(status: JobStatus, overrides: Partial<TransitionJobSnapshot> = {}): TransitionJobSnapshot {
  return {
    id: "job-1",
    jobNumber: "RD-1001",
    status,
    technicianId: TECH_ID,
    customerId: CUSTOMER_ID,
    quoteAmountPaise: 150_000,
    finalAmountPaise: null,
    hasAfterPhoto: true,
    ...overrides,
  };
}

function actor(type: ActorType): JobActor {
  switch (type) {
    case "ADMIN":
      return { type, userId: "admin-1" };
    case "TECHNICIAN":
      return { type, userId: TECH_ID };
    case "CUSTOMER":
      return { type, customerId: CUSTOMER_ID };
    case "SYSTEM":
      return { type, source: "razorpay_webhook" };
  }
}

/** Input that satisfies every per-status requirement, so only the role/edge rules decide. */
function validInput(to: JobStatus, actorType: ActorType): TransitionInput {
  return {
    ...(to === "QUOTE_SENT" && { quoteAmountPaise: 150_000 }),
    ...(to === "PAID" && actorType === "SYSTEM" && { payment: { razorpayPaymentId: "pay_1" } }),
  };
}

describe("transition matrix (every from × to × actor)", () => {
  const cases = STATUSES.flatMap((from) =>
    STATUSES.filter((to) => to !== from).flatMap((to) => ACTOR_TYPES.map((a) => [from, to, a] as const)),
  );

  it("covers all 440 combinations", () => {
    expect(cases).toHaveLength(11 * 10 * 4);
  });

  it.each(cases)("%s → %s by %s", (from, to, actorType) => {
    const allowedActors = SPEC[`${from}>${to}`];
    const result = checkTransition(job(from), to, actor(actorType), validInput(to, actorType));

    if (allowedActors?.includes(actorType)) {
      expect(result).toMatchObject({ ok: true });
    } else if (!allowedActors) {
      expect(result).toMatchObject({ ok: false, code: "INVALID_TRANSITION" });
    } else {
      expect(result).toMatchObject({ ok: false, code: "FORBIDDEN" });
    }
  });

  it("has no rules beyond the spec", () => {
    expect(TRANSITION_RULES).toHaveLength(Object.keys(SPEC).length);
  });

  it.each(STATUSES)("rejects a no-op move %s → %s", (status) => {
    expect(checkTransition(job(status), status, actor("ADMIN"))).toMatchObject({
      ok: false,
      code: "INVALID_TRANSITION",
    });
  });

  it("treats terminal statuses as final for everyone", () => {
    for (const from of ["DELIVERED", "RETURNED", "CANCELLED"] as const) {
      for (const a of ACTOR_TYPES) expect(allowedTransitions(job(from), actor(a))).toEqual([]);
    }
  });
});

describe("visibility (technician / customer isolation)", () => {
  it("hides another technician's job as NOT_FOUND, even for a valid transition", () => {
    const result = checkTransition(job("RECEIVED", { technicianId: OTHER_TECH_ID }), "DIAGNOSED", actor("TECHNICIAN"));
    expect(result).toEqual({ ok: false, code: "NOT_FOUND", message: "Job not found." });
  });

  it("hides unassigned jobs from technicians but not admins", () => {
    const unassigned = job("RECEIVED", { technicianId: null });
    expect(checkTransition(unassigned, "DIAGNOSED", actor("TECHNICIAN"))).toMatchObject({ code: "NOT_FOUND" });
    expect(checkTransition(unassigned, "DIAGNOSED", actor("ADMIN"))).toMatchObject({ ok: true });
  });

  it("hides other customers' jobs", () => {
    const result = checkTransition(job("QUOTE_SENT", { customerId: "cust-2" }), "APPROVED", actor("CUSTOMER"));
    expect(result).toMatchObject({ ok: false, code: "NOT_FOUND" });
  });
});

describe("per-transition requirements", () => {
  it("requires a quote amount for QUOTE_SENT", () => {
    expect(checkTransition(job("DIAGNOSED"), "QUOTE_SENT", actor("TECHNICIAN"), {})).toMatchObject({
      ok: false,
      code: "VALIDATION",
      message: "A quote amount is required.",
    });
  });

  it.each([0, -100, 10.5, 100_000_001, Number.NaN])("rejects quote amount %s", (amount) => {
    expect(checkTransition(job("DIAGNOSED"), "QUOTE_SENT", actor("ADMIN"), { quoteAmountPaise: amount })).toMatchObject(
      { ok: false, code: "VALIDATION" },
    );
  });

  it("accepts the maximum quote amount", () => {
    expect(
      checkTransition(job("DIAGNOSED"), "QUOTE_SENT", actor("ADMIN"), { quoteAmountPaise: 100_000_000 }),
    ).toMatchObject({ ok: true });
  });

  it("requires an after-repair photo for READY", () => {
    const result = checkTransition(job("IN_REPAIR", { hasAfterPhoto: false }), "READY", actor("TECHNICIAN"));
    expect(result).toMatchObject({ ok: false, code: "VALIDATION" });
    expect(result.ok === false && result.message).toMatch(/after-repair photo/);
  });

  it("requires a verified payment reference when the system marks PAID", () => {
    expect(checkTransition(job("READY"), "PAID", actor("SYSTEM"), {})).toMatchObject({ ok: false, code: "VALIDATION" });
  });

  it("does not let an admin confirm an online payment by hand", () => {
    const result = checkTransition(job("READY"), "PAID", actor("ADMIN"), {
      payment: { razorpayPaymentId: "pay_fake" },
    });
    expect(result).toMatchObject({ ok: false, code: "FORBIDDEN" });
  });

  it("refuses to bill a job with no amount", () => {
    const noAmount = job("READY", { quoteAmountPaise: null, finalAmountPaise: null });
    expect(checkTransition(noAmount, "PAID", actor("ADMIN"))).toMatchObject({ ok: false, code: "VALIDATION" });
  });

  it("validates the optional diagnosis fee on RETURNED", () => {
    expect(checkTransition(job("REJECTED"), "RETURNED", actor("ADMIN"), { diagnosisFeePaise: -1 })).toMatchObject({
      code: "VALIDATION",
    });
    expect(checkTransition(job("REJECTED"), "RETURNED", actor("ADMIN"), { diagnosisFeePaise: 0 })).toMatchObject({
      ok: true,
    });
    expect(checkTransition(job("REJECTED"), "RETURNED", actor("ADMIN"))).toMatchObject({ ok: true });
  });
});

describe("allowedTransitions (drives UI buttons)", () => {
  it("lists admin choices on a sent quote", () => {
    expect(allowedTransitions(job("QUOTE_SENT"), actor("ADMIN"))).toEqual(["APPROVED", "REJECTED", "CANCELLED"]);
  });

  it("lists customer choices on a sent quote", () => {
    expect(allowedTransitions(job("QUOTE_SENT"), actor("CUSTOMER"))).toEqual(["APPROVED", "REJECTED"]);
  });

  it("gives technicians nothing on jobs that aren't theirs", () => {
    expect(allowedTransitions(job("APPROVED", { technicianId: OTHER_TECH_ID }), actor("TECHNICIAN"))).toEqual([]);
    expect(allowedTransitions(job("APPROVED"), actor("TECHNICIAN"))).toEqual(["IN_REPAIR"]);
  });
});

describe("buildTransitionCommand", () => {
  it("records the quote, its timestamp and resets the reminder", () => {
    const cmd = buildTransitionCommand(
      job("DIAGNOSED"),
      "QUOTE_SENT",
      actor("TECHNICIAN"),
      { quoteAmountPaise: 249_900 },
      NOW,
    );
    expect(cmd.jobUpdate).toEqual({ quoteAmountPaise: 249_900, quoteSentAt: NOW, quoteReminderSentAt: null });
    expect(cmd.event).toEqual({
      fromStatus: "DIAGNOSED",
      toStatus: "QUOTE_SENT",
      actorType: "TECHNICIAN",
      actorId: TECH_ID,
      note: null,
    });
    expect(cmd.audit).toMatchObject({
      actorId: TECH_ID,
      action: "job.status_changed",
      entity: "Job",
      entityId: "job-1",
      metadata: { jobNumber: "RD-1001", from: "DIAGNOSED", to: "QUOTE_SENT", quoteAmountPaise: 249_900 },
    });
    expect(cmd.payment).toBeUndefined();
  });

  it("stores diagnosis notes when diagnosing", () => {
    const cmd = buildTransitionCommand(
      job("RECEIVED"),
      "DIAGNOSED",
      actor("TECHNICIAN"),
      { diagnosisNotes: "Broken LCD" },
      NOW,
    );
    expect(cmd.jobUpdate).toEqual({ diagnosisNotes: "Broken LCD" });
  });

  it("fixes the final amount from the quote when the job becomes READY", () => {
    const cmd = buildTransitionCommand(job("IN_REPAIR"), "READY", actor("TECHNICIAN"), {}, NOW);
    expect(cmd.jobUpdate).toEqual({ finalAmountPaise: 150_000, readyAt: NOW, pickupReminderSentAt: null });
  });

  it("creates a cash payment for an admin-recorded PAID", () => {
    const cmd = buildTransitionCommand(job("READY", { finalAmountPaise: 175_000 }), "PAID", actor("ADMIN"), {}, NOW);
    expect(cmd.payment).toEqual({ kind: "cash", amountPaise: 175_000, paidAt: NOW });
    expect(cmd.audit.metadata).toMatchObject({ paymentMethod: "CASH", amountPaise: 175_000 });
  });

  it("settles the online payment for a webhook PAID", () => {
    const cmd = buildTransitionCommand(
      job("READY", { finalAmountPaise: 175_000 }),
      "PAID",
      actor("SYSTEM"),
      { payment: { razorpayPaymentId: "pay_9", razorpayPaymentLinkId: "plink_9" } },
      NOW,
    );
    expect(cmd.payment).toEqual({
      kind: "online",
      amountPaise: 175_000,
      paidAt: NOW,
      razorpayPaymentId: "pay_9",
      razorpayPaymentLinkId: "plink_9",
    });
    expect(cmd.event.actorId).toBeNull();
    expect(cmd.audit.actorId).toBeNull();
    expect(cmd.audit.metadata).toMatchObject({ source: "razorpay_webhook", paymentMethod: "ONLINE" });
  });

  it("keeps customer ids out of the users FK but in the timeline and metadata", () => {
    const cmd = buildTransitionCommand(job("QUOTE_SENT"), "APPROVED", actor("CUSTOMER"), {}, NOW);
    expect(cmd.event.actorId).toBe(CUSTOMER_ID);
    expect(cmd.audit.actorId).toBeNull();
    expect(cmd.audit.metadata).toMatchObject({ customerId: CUSTOMER_ID });
  });

  it("stamps delivery time and trims notes", () => {
    const cmd = buildTransitionCommand(
      job("PAID"),
      "DELIVERED",
      actor("ADMIN"),
      { note: "  Collected by brother  " },
      NOW,
    );
    expect(cmd.jobUpdate).toEqual({ deliveredAt: NOW });
    expect(cmd.event.note).toBe("Collected by brother");
    expect(cmd.audit.metadata).toMatchObject({ note: "Collected by brother" });
  });

  it("records an optional diagnosis fee on RETURNED", () => {
    const cmd = buildTransitionCommand(job("REJECTED"), "RETURNED", actor("ADMIN"), { diagnosisFeePaise: 20_000 }, NOW);
    expect(cmd.jobUpdate).toEqual({ diagnosisFeePaise: 20_000 });
  });
});
