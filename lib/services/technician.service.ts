import "server-only";
import bcrypt from "bcryptjs";
import type { CurrentUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { Prisma } from "@/lib/generated/prisma/client";
import type { JobStatus } from "@/lib/generated/prisma/enums";
import { OPEN_JOB_STATUSES } from "@/lib/jobs/status";
import { logger } from "@/lib/logger";
import { addDays } from "@/lib/time";
import { createTechnicianSchema, updateTechnicianSchema } from "@/lib/validations/people";
import { parseOrThrow } from "@/lib/validations/parse";

const BCRYPT_COST = 12;

export function defaultAvatarUrl(name: string): string {
  return `https://api.dicebear.com/9.x/notionists/svg?seed=${encodeURIComponent(name)}&backgroundColor=eef2ff`;
}

/** Active technicians for assignment dropdowns. */
export async function listActiveTechnicians() {
  return db.user.findMany({
    where: { role: "TECHNICIAN", isActive: true },
    orderBy: { name: "asc" },
    select: { id: true, name: true, avatarUrl: true },
  });
}

export interface TechnicianWorkload {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
  isActive: boolean;
  createdAt: Date;
  openJobs: number;
  byStatus: Partial<Record<JobStatus, number>>;
  completedLast30Days: number;
}

/** All technicians (active first) with their current open-job workload. */
export async function listTechniciansWithWorkload(now = new Date()): Promise<TechnicianWorkload[]> {
  const [techs, open, completed] = await Promise.all([
    db.user.findMany({
      where: { role: "TECHNICIAN" },
      orderBy: [{ isActive: "desc" }, { name: "asc" }],
      select: { id: true, name: true, email: true, avatarUrl: true, isActive: true, createdAt: true },
    }),
    db.job.groupBy({
      by: ["technicianId", "status"],
      where: { technicianId: { not: null }, status: { in: [...OPEN_JOB_STATUSES] } },
      _count: { _all: true },
    }),
    db.job.groupBy({
      by: ["technicianId"],
      where: { technicianId: { not: null }, status: "DELIVERED", deliveredAt: { gte: addDays(now, -30) } },
      _count: { _all: true },
    }),
  ]);

  return techs.map((t) => {
    const mine = open.filter((g) => g.technicianId === t.id);
    return {
      ...t,
      openJobs: mine.reduce((s, g) => s + g._count._all, 0),
      byStatus: Object.fromEntries(mine.map((g) => [g.status, g._count._all])),
      completedLast30Days: completed.find((g) => g.technicianId === t.id)?._count._all ?? 0,
    };
  });
}

function emailTaken(error: unknown): never {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    throw new AppError("VALIDATION", "That email is already in use.", { fieldErrors: { email: ["That email is already in use"] } });
  }
  throw error;
}

export async function createTechnician(raw: unknown, actor: CurrentUser) {
  const input = parseOrThrow(createTechnicianSchema, raw);
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_COST);
  try {
    const tech = await db.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          name: input.name,
          email: input.email,
          passwordHash,
          role: "TECHNICIAN",
          avatarUrl: input.avatarUrl ?? defaultAvatarUrl(input.name),
        },
        select: { id: true, name: true },
      });
      await tx.auditLog.create({
        data: { actorId: actor.id, action: "technician.created", entity: "User", entityId: created.id, metadata: { name: created.name, email: input.email } },
      });
      return created;
    });
    logger.info("technician.created", { technicianId: tech.id, actorId: actor.id });
    return tech;
  } catch (error) {
    emailTaken(error);
  }
}

export async function updateTechnician(technicianId: string, raw: unknown, actor: CurrentUser) {
  const input = parseOrThrow(updateTechnicianSchema, raw);
  const existing = await db.user.findUnique({ where: { id: technicianId }, select: { role: true } });
  if (!existing || existing.role !== "TECHNICIAN") throw new AppError("NOT_FOUND", "Technician not found.");

  const passwordHash = input.password ? await bcrypt.hash(input.password, BCRYPT_COST) : undefined;
  try {
    await db.$transaction([
      db.user.update({
        where: { id: technicianId },
        data: {
          name: input.name,
          email: input.email,
          avatarUrl: input.avatarUrl ?? defaultAvatarUrl(input.name),
          ...(passwordHash && { passwordHash }),
        },
      }),
      db.auditLog.create({
        data: {
          actorId: actor.id,
          action: "technician.updated",
          entity: "User",
          entityId: technicianId,
          // Record *that* the password changed, never the password.
          metadata: { name: input.name, email: input.email, passwordChanged: Boolean(passwordHash) },
        },
      }),
    ]);
  } catch (error) {
    emailTaken(error);
  }
}

/**
 * Soft delete: a deactivated technician can't sign in (checked at login and on every
 * request), but their history and assigned jobs stay intact for reassignment.
 */
export async function setTechnicianActive(technicianId: string, isActive: boolean, actor: CurrentUser) {
  const tech = await db.user.findUnique({ where: { id: technicianId }, select: { role: true, name: true } });
  if (!tech || tech.role !== "TECHNICIAN") throw new AppError("NOT_FOUND", "Technician not found.");

  const openJobs = await db.job.count({ where: { technicianId, status: { in: [...OPEN_JOB_STATUSES] } } });
  await db.$transaction([
    db.user.update({ where: { id: technicianId }, data: { isActive } }),
    db.auditLog.create({
      data: {
        actorId: actor.id,
        action: isActive ? "technician.reactivated" : "technician.deactivated",
        entity: "User",
        entityId: technicianId,
        metadata: { name: tech.name, openJobs },
      },
    }),
  ]);
  logger.info(isActive ? "technician.reactivated" : "technician.deactivated", { technicianId, actorId: actor.id });
  return { openJobs };
}
