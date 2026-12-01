import "server-only";
import { randomBytes } from "node:crypto";
import { z } from "zod";
import type { CurrentUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { deferAfterResponse } from "@/lib/defer";
import { AppError } from "@/lib/errors";
import type { Prisma } from "@/lib/generated/prisma/client";
import { JOB_NUMBER_COUNTER_KEY, JOB_NUMBER_START, formatJobNumber } from "@/lib/jobs/job-number";
import { CLOSED_JOB_STATUSES } from "@/lib/jobs/status";
import { logger } from "@/lib/logger";
import { createJobSchema, jobDetailsSchema } from "@/lib/validations/job";
import { parseOrThrow } from "@/lib/validations/parse";
import { createJobNotifier } from "./notification.service";

// Job lifecycle operations that are NOT status changes: create, edit details, assign.
// Status changes go exclusively through job.service.transitionJob().

function newTrackingToken(): string {
  // 192 bits of randomness: unguessable, URL-safe, and short enough for a QR code.
  return randomBytes(24).toString("base64url");
}

async function assertAssignableTechnician(client: Prisma.TransactionClient | typeof db, technicianId: string) {
  const tech = await client.user.findUnique({
    where: { id: technicianId },
    select: { role: true, isActive: true },
  });
  if (!tech || tech.role !== "TECHNICIAN" || !tech.isActive) {
    throw new AppError("VALIDATION", "Choose an active technician.", {
      fieldErrors: { technicianId: ["Choose an active technician"] },
    });
  }
}

async function findOpenJob(jobId: string) {
  const job = await db.job.findUnique({ where: { id: jobId }, select: { id: true, jobNumber: true, status: true, technicianId: true } });
  if (!job) throw new AppError("NOT_FOUND", "Job not found.");
  if (CLOSED_JOB_STATUSES.includes(job.status)) {
    throw new AppError("INVALID_TRANSITION", `${job.jobNumber} is closed and can't be changed.`);
  }
  return job;
}

export async function createJob(raw: unknown, actor: CurrentUser): Promise<{ id: string; jobNumber: string }> {
  const input = parseOrThrow(createJobSchema, raw);
  if (input.technicianId) await assertAssignableTechnician(db, input.technicianId);

  const job = await db.$transaction(async (tx) => {
    // Phone is the customer's identity at the counter: reuse the record, refresh name/email.
    const customer = await tx.customer.upsert({
      where: { phone: input.customerPhone },
      create: { name: input.customerName, phone: input.customerPhone, email: input.customerEmail ?? null },
      update: { name: input.customerName, ...(input.customerEmail && { email: input.customerEmail }) },
    });

    // Row-locked increment: concurrent creates get consecutive, unique RD numbers.
    const counter = await tx.counter.upsert({
      where: { key: JOB_NUMBER_COUNTER_KEY },
      create: { key: JOB_NUMBER_COUNTER_KEY, value: JOB_NUMBER_START + 1 },
      update: { value: { increment: 1 } },
    });

    const created = await tx.job.create({
      data: {
        jobNumber: formatJobNumber(counter.value),
        customerId: customer.id,
        technicianId: input.technicianId ?? null,
        deviceType: input.deviceType,
        brand: input.brand,
        model: input.model,
        serialOrImei: input.serialOrImei ?? null,
        problemDescription: input.problemDescription,
        accessoriesReceived: input.accessoriesReceived ?? null,
        expectedReadyAt: input.expectedReadyAt ?? null,
        trackingToken: newTrackingToken(),
        status: "RECEIVED",
      },
      select: { id: true, jobNumber: true },
    });

    await tx.jobEvent.create({
      data: { jobId: created.id, fromStatus: null, toStatus: "RECEIVED", actorType: "ADMIN", actorId: actor.id },
    });
    await tx.auditLog.create({
      data: {
        actorId: actor.id,
        action: "job.created",
        entity: "Job",
        entityId: created.id,
        metadata: { jobNumber: created.jobNumber, customerId: customer.id, technicianId: input.technicianId ?? null },
      },
    });
    return created;
  });

  logger.info("job.created", { jobId: job.id, jobNumber: job.jobNumber, actorId: actor.id });
  // "We've received your device" + tracking link. Never blocks or fails the creation.
  deferAfterResponse(() => createJobNotifier().jobStatusChanged(job.id, "RECEIVED"));
  return job;
}

export async function updateJobDetails(jobId: string, raw: unknown, actor: CurrentUser) {
  const input = parseOrThrow(jobDetailsSchema, raw);
  const job = await findOpenJob(jobId);

  const data = {
    deviceType: input.deviceType,
    brand: input.brand,
    model: input.model,
    serialOrImei: input.serialOrImei ?? null,
    problemDescription: input.problemDescription,
    accessoriesReceived: input.accessoriesReceived ?? null,
    expectedReadyAt: input.expectedReadyAt ?? null,
  };

  await db.$transaction([
    db.job.update({ where: { id: job.id }, data }),
    db.auditLog.create({
      data: {
        actorId: actor.id,
        action: "job.updated",
        entity: "Job",
        entityId: job.id,
        metadata: { jobNumber: job.jobNumber, fields: Object.keys(data) },
      },
    }),
  ]);
  return job;
}

export async function assignTechnician(jobId: string, technicianId: string | null, actor: CurrentUser) {
  const job = await findOpenJob(jobId);
  if (technicianId) await assertAssignableTechnician(db, technicianId);
  if (job.technicianId === technicianId) return job;

  await db.$transaction([
    db.job.update({ where: { id: job.id }, data: { technicianId } }),
    db.auditLog.create({
      data: {
        actorId: actor.id,
        action: technicianId ? "job.assigned" : "job.unassigned",
        entity: "Job",
        entityId: job.id,
        metadata: { jobNumber: job.jobNumber, from: job.technicianId, to: technicianId },
      },
    }),
  ]);
  logger.info("job.assigned", { jobId: job.id, from: job.technicianId, to: technicianId, actorId: actor.id });
  return job;
}

const bulkAssignSchema = z.object({
  jobIds: z.array(z.string().min(1).max(40)).min(1, "Select at least one job").max(100, "Select at most 100 jobs"),
  technicianId: z.string().min(1, "Choose a technician").max(40),
});

/** Assigns many jobs at once; closed jobs in the selection are skipped, not failed. */
export async function bulkAssignTechnician(raw: unknown, actor: CurrentUser) {
  const { jobIds, technicianId } = parseOrThrow(bulkAssignSchema, raw);
  await assertAssignableTechnician(db, technicianId);

  const jobs = await db.job.findMany({
    where: { id: { in: jobIds }, status: { notIn: [...CLOSED_JOB_STATUSES] } },
    select: { id: true, jobNumber: true, technicianId: true },
  });
  const toChange = jobs.filter((j) => j.technicianId !== technicianId);

  if (toChange.length > 0) {
    await db.$transaction([
      db.job.updateMany({ where: { id: { in: toChange.map((j) => j.id) } }, data: { technicianId } }),
      db.auditLog.createMany({
        data: toChange.map((j) => ({
          actorId: actor.id,
          action: "job.assigned",
          entity: "Job",
          entityId: j.id,
          metadata: { jobNumber: j.jobNumber, from: j.technicianId, to: technicianId, bulk: true },
        })),
      }),
    ]);
  }
  return { updated: toChange.length, skipped: jobIds.length - jobs.length };
}
