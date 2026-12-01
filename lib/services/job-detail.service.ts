import "server-only";
import { db } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import type { ActorType } from "@/lib/generated/prisma/enums";
import { allowedTransitions, canActorSeeJob, payableAmountPaise, type JobActor } from "@/lib/jobs/transitions";
import { trackingUrl } from "@/lib/notifications/templates";

export interface TimelineEntry {
  id: string;
  fromStatus: string | null;
  toStatus: import("@/lib/generated/prisma/enums").JobStatus;
  actorType: ActorType;
  actorName: string;
  note: string | null;
  createdAt: Date;
}

/**
 * Everything the job detail page shows. Returns null when the job doesn't exist
 * OR the viewer may not see it (technicians: only their own jobs), so callers
 * render a 404 in both cases and never leak existence.
 */
export async function getJobDetail(jobId: string, viewer: JobActor) {
  const job = await db.job.findUnique({
    where: { id: jobId },
    include: {
      customer: true,
      technician: { select: { id: true, name: true, email: true, avatarUrl: true, isActive: true } },
      photos: { orderBy: { createdAt: "asc" }, include: { uploadedBy: { select: { name: true } } } },
      events: { orderBy: { createdAt: "asc" } },
      payments: { orderBy: { createdAt: "desc" } },
      notifications: { orderBy: { createdAt: "desc" }, take: 10 },
    },
  });
  if (!job || !canActorSeeJob(job, viewer)) return null;

  // Resolve "who did it" for the timeline in one query.
  const staffIds = [...new Set(job.events.filter((e) => e.actorType === "ADMIN" || e.actorType === "TECHNICIAN").map((e) => e.actorId!))];
  const staff = staffIds.length
    ? await db.user.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true } })
    : [];
  const nameOf = new Map(staff.map((u) => [u.id, u.name]));

  const timeline: TimelineEntry[] = job.events.map((e) => ({
    id: e.id,
    fromStatus: e.fromStatus,
    toStatus: e.toStatus,
    actorType: e.actorType,
    actorName:
      e.actorType === "CUSTOMER"
        ? job.customer.name
        : e.actorType === "SYSTEM"
          ? "Razorpay"
          : (e.actorId && nameOf.get(e.actorId)) || "Staff",
    note: e.note,
    createdAt: e.createdAt,
  }));

  const hasAfterPhoto = job.photos.some((p) => p.type === "AFTER");

  return {
    ...job,
    timeline,
    hasAfterPhoto,
    payablePaise: payableAmountPaise(job),
    paidPaise: job.payments.filter((p) => p.status === "PAID").reduce((sum, p) => sum + p.amountPaise, 0),
    allowed: allowedTransitions(job, viewer),
    trackingUrl: trackingUrl(serverEnv().APP_URL, job.trackingToken),
  };
}

export type JobDetail = NonNullable<Awaited<ReturnType<typeof getJobDetail>>>;
