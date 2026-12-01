import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} })); // the repository/service get an explicit test client

import type { PrismaClient } from "@/lib/generated/prisma/client";
import type { JobStatus } from "@/lib/generated/prisma/enums";
import { buildTransitionCommand, type JobActor, type TransitionJobSnapshot } from "@/lib/jobs/transitions";
import { createPrismaJobRepository, type JobRepository } from "@/lib/services/job.repository";
import { createJobService } from "@/lib/services/job.service";
import { createTestClient, resetDatabase } from "./test-db";

const NOW = new Date("2026-12-01T10:00:00Z");
let client: PrismaClient;
let repo: JobRepository;
let ids: { admin: string; tech: string; otherTech: string; customer: string };

beforeAll(async () => {
  client = createTestClient();
  repo = createPrismaJobRepository(client);
});

afterAll(async () => {
  await client.$disconnect();
});

beforeEach(async () => {
  await resetDatabase(client);
  const user = (name: string, role: "ADMIN" | "TECHNICIAN") =>
    client.user.create({ data: { name, email: `${name.toLowerCase()}@test.local`, passwordHash: "x", role } });
  const [admin, tech, otherTech] = await Promise.all([
    user("Admin", "ADMIN"),
    user("Arjun", "TECHNICIAN"),
    user("Priya", "TECHNICIAN"),
  ]);
  const customer = await client.customer.create({ data: { name: "Aarav", phone: "9876543210" } });
  ids = { admin: admin.id, tech: tech.id, otherTech: otherTech.id, customer: customer.id };
});

let seq = 0;
async function createJob(
  status: JobStatus,
  extra: { quoteAmountPaise?: number; finalAmountPaise?: number; technicianId?: string } = {},
) {
  seq += 1;
  return client.job.create({
    data: {
      jobNumber: `RD-T${seq}`,
      customerId: ids.customer,
      technicianId: extra.technicianId ?? ids.tech,
      deviceType: "PHONE",
      brand: "Apple",
      model: "iPhone 13",
      problemDescription: "Cracked screen",
      status,
      trackingToken: `tok_${seq}_${Date.now()}`,
      quoteAmountPaise: extra.quoteAmountPaise ?? null,
      finalAmountPaise: extra.finalAmountPaise ?? null,
    },
  });
}

async function snapshot(jobId: string): Promise<TransitionJobSnapshot> {
  const s = await repo.findForTransition(jobId);
  if (!s) throw new Error("job missing");
  return s;
}

const counts = async (jobId: string) => ({
  events: await client.jobEvent.count({ where: { jobId } }),
  audits: await client.auditLog.count({ where: { entityId: jobId } }),
  payments: await client.payment.count({ where: { jobId } }),
});

describe("PrismaJobRepository", () => {
  it("reports whether an after-repair photo exists", async () => {
    const job = await createJob("IN_REPAIR");
    expect((await snapshot(job.id)).hasAfterPhoto).toBe(false);
    await client.jobPhoto.create({
      data: { jobId: job.id, url: "https://x/a.jpg", type: "BEFORE", uploadedById: ids.admin },
    });
    expect((await snapshot(job.id)).hasAfterPhoto).toBe(false);
    await client.jobPhoto.create({
      data: { jobId: job.id, url: "https://x/b.jpg", type: "AFTER", uploadedById: ids.tech },
    });
    expect((await snapshot(job.id)).hasAfterPhoto).toBe(true);
  });

  it("writes status, timeline event and audit row together", async () => {
    const job = await createJob("DIAGNOSED");
    const actor: JobActor = { type: "TECHNICIAN", userId: ids.tech };
    const cmd = buildTransitionCommand(await snapshot(job.id), "QUOTE_SENT", actor, { quoteAmountPaise: 249_900 }, NOW);

    await expect(repo.applyTransition(cmd)).resolves.toBe("applied");

    const saved = await client.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(saved).toMatchObject({ status: "QUOTE_SENT", quoteAmountPaise: 249_900, quoteSentAt: NOW });
    const event = await client.jobEvent.findFirstOrThrow({ where: { jobId: job.id } });
    expect(event).toMatchObject({
      fromStatus: "DIAGNOSED",
      toStatus: "QUOTE_SENT",
      actorType: "TECHNICIAN",
      actorId: ids.tech,
    });
    const audit = await client.auditLog.findFirstOrThrow({ where: { entityId: job.id } });
    expect(audit).toMatchObject({ actorId: ids.tech, action: "job.status_changed", entity: "Job" });
    expect(audit.metadata).toMatchObject({ from: "DIAGNOSED", to: "QUOTE_SENT", quoteAmountPaise: 249_900 });
  });

  it("returns conflict and writes nothing when the status already moved on", async () => {
    const job = await createJob("RECEIVED");
    const stale = await snapshot(job.id);
    await client.job.update({ where: { id: job.id }, data: { status: "CANCELLED" } }); // someone else got there first

    const cmd = buildTransitionCommand(stale, "DIAGNOSED", { type: "ADMIN", userId: ids.admin }, {}, NOW);
    await expect(repo.applyTransition(cmd)).resolves.toBe("conflict");
    expect(await counts(job.id)).toEqual({ events: 0, audits: 0, payments: 0 });
    expect((await client.job.findUniqueOrThrow({ where: { id: job.id } })).status).toBe("CANCELLED");
  });

  it("lets exactly one of two concurrent identical transitions through (no double payment)", async () => {
    const job = await createJob("READY", { quoteAmountPaise: 50_000, finalAmountPaise: 50_000 });
    const snap = await snapshot(job.id);
    const cmd = () => buildTransitionCommand(snap, "PAID", { type: "ADMIN", userId: ids.admin }, {}, NOW);

    const outcomes = await Promise.all([repo.applyTransition(cmd()), repo.applyTransition(cmd())]);

    expect(outcomes.sort()).toEqual(["applied", "conflict"]);
    expect(await counts(job.id)).toEqual({ events: 1, audits: 1, payments: 1 });
  });

  it("rolls back everything if any write in the transaction fails", async () => {
    const job = await createJob("RECEIVED");
    const cmd = buildTransitionCommand(
      await snapshot(job.id),
      "DIAGNOSED",
      { type: "ADMIN", userId: ids.admin },
      {},
      NOW,
    );
    cmd.audit.actorId = "user-that-does-not-exist"; // violates the audit_logs → users FK

    await expect(repo.applyTransition(cmd)).rejects.toThrow();
    expect((await client.job.findUniqueOrThrow({ where: { id: job.id } })).status).toBe("RECEIVED");
    expect(await counts(job.id)).toEqual({ events: 0, audits: 0, payments: 0 });
  });

  it("records a cash payment as PAID with a timestamp", async () => {
    const job = await createJob("READY", { quoteAmountPaise: 99_900, finalAmountPaise: 99_900 });
    const cmd = buildTransitionCommand(await snapshot(job.id), "PAID", { type: "ADMIN", userId: ids.admin }, {}, NOW);
    await repo.applyTransition(cmd);

    const payment = await client.payment.findFirstOrThrow({ where: { jobId: job.id } });
    expect(payment).toMatchObject({
      method: "CASH",
      status: "PAID",
      amountPaise: 99_900,
      paidAt: NOW,
      razorpayPaymentLinkId: null,
    });
  });

  it("settles the existing payment link for an online payment instead of duplicating it", async () => {
    const job = await createJob("READY", { quoteAmountPaise: 120_000, finalAmountPaise: 120_000 });
    await client.payment.create({
      data: {
        jobId: job.id,
        method: "ONLINE",
        status: "CREATED",
        amountPaise: 120_000,
        razorpayPaymentLinkId: "plink_1",
      },
    });

    const cmd = buildTransitionCommand(
      await snapshot(job.id),
      "PAID",
      { type: "SYSTEM", source: "razorpay_webhook" },
      { payment: { razorpayPaymentId: "pay_1", razorpayPaymentLinkId: "plink_1" } },
      NOW,
    );
    await repo.applyTransition(cmd);

    const payments = await client.payment.findMany({ where: { jobId: job.id } });
    expect(payments).toHaveLength(1);
    expect(payments[0]).toMatchObject({ status: "PAID", razorpayPaymentId: "pay_1", paidAt: NOW });
  });
});

describe("job.service with the real database", () => {
  const service = () =>
    createJobService({
      repo,
      notifier: { jobStatusChanged: async () => {} },
      now: () => NOW,
      defer: () => {},
    });

  it("never lets a technician change another technician's job", async () => {
    const job = await createJob("RECEIVED", { technicianId: ids.otherTech });

    await expect(
      service().transitionJob(job.id, "DIAGNOSED", { type: "TECHNICIAN", userId: ids.tech }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    expect((await client.job.findUniqueOrThrow({ where: { id: job.id } })).status).toBe("RECEIVED");
    expect(await counts(job.id)).toEqual({ events: 0, audits: 0, payments: 0 });
  });

  it("runs a full repair end to end", async () => {
    const job = await createJob("RECEIVED");
    const tech: JobActor = { type: "TECHNICIAN", userId: ids.tech };
    const s = service();

    await s.transitionJob(job.id, "DIAGNOSED", tech, { diagnosisNotes: "Display broken" });
    await s.transitionJob(job.id, "QUOTE_SENT", tech, { quoteAmountPaise: 300_000 });
    await s.transitionJob(job.id, "APPROVED", { type: "CUSTOMER", customerId: ids.customer });
    await s.transitionJob(job.id, "IN_REPAIR", tech);
    await client.jobPhoto.create({
      data: { jobId: job.id, url: "https://x/after.jpg", type: "AFTER", uploadedById: ids.tech },
    });
    await s.transitionJob(job.id, "READY", tech);
    await s.transitionJob(job.id, "PAID", { type: "ADMIN", userId: ids.admin });
    await s.transitionJob(job.id, "DELIVERED", { type: "ADMIN", userId: ids.admin });

    const saved = await client.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(saved).toMatchObject({ status: "DELIVERED", finalAmountPaise: 300_000, diagnosisNotes: "Display broken" });
    expect(saved.readyAt).toEqual(NOW);
    expect(saved.deliveredAt).toEqual(NOW);
    expect(await counts(job.id)).toEqual({ events: 7, audits: 7, payments: 1 });
  });
});
