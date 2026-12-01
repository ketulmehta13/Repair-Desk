import "server-only";
import { z } from "zod";
import type { CurrentUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { CLOSED_JOB_STATUSES, type JobStatus } from "@/lib/jobs/status";
import { canActorSeeJob } from "@/lib/jobs/transitions";
import { uploads, type UploadTicket } from "@/lib/integrations/uploads";
import { logger } from "@/lib/logger";
import { parseOrThrow } from "@/lib/validations/parse";

export const MAX_PHOTOS_PER_JOB = 20;

// AFTER photos document the finished repair, so only once work has started.
const AFTER_ALLOWED: readonly JobStatus[] = ["IN_REPAIR", "READY"];

const photoTypeSchema = z.enum(["BEFORE", "AFTER"]);
const attachSchema = z.object({
  type: photoTypeSchema,
  url: z.string().min(1).max(500),
});

export const jobPhotoFolder = (jobId: string) => `repairdesk/jobs/${jobId}`;

/** Loads the job and enforces who may add which photo type right now. */
async function assertCanAddPhoto(jobId: string, type: "BEFORE" | "AFTER", user: CurrentUser) {
  const job = await db.job.findUnique({
    where: { id: jobId },
    select: { id: true, jobNumber: true, status: true, technicianId: true, customerId: true, _count: { select: { photos: true } } },
  });
  const actor = user.role === "ADMIN" ? { type: "ADMIN" as const, userId: user.id } : { type: "TECHNICIAN" as const, userId: user.id };
  if (!job || !canActorSeeJob(job, actor)) throw new AppError("NOT_FOUND", "Job not found.");
  if (CLOSED_JOB_STATUSES.includes(job.status) || job.status === "PAID") {
    throw new AppError("INVALID_TRANSITION", "Photos can't be added to this job any more.");
  }
  if (type === "AFTER" && !AFTER_ALLOWED.includes(job.status)) {
    throw new AppError("INVALID_TRANSITION", "After-repair photos can be added once the repair has started.");
  }
  if (job._count.photos >= MAX_PHOTOS_PER_JOB) {
    throw new AppError("VALIDATION", `A job can have at most ${MAX_PHOTOS_PER_JOB} photos.`);
  }
  return job;
}

/** Step 1: authorise an upload and hand the browser a short-lived signed ticket. */
export async function createPhotoUploadTicket(jobId: string, rawType: unknown, user: CurrentUser): Promise<UploadTicket> {
  const type = parseOrThrow(photoTypeSchema, rawType);
  await assertCanAddPhoto(jobId, type, user);
  return uploads().createTicket(jobPhotoFolder(jobId));
}

/** Step 2: after the browser uploaded, verify with the provider and store ONLY the URL. */
export async function attachPhoto(jobId: string, raw: unknown, user: CurrentUser) {
  const { type, url } = parseOrThrow(attachSchema, raw);
  const job = await assertCanAddPhoto(jobId, type, user);

  const verified = await uploads().verify(url, jobPhotoFolder(jobId));
  if (!verified) {
    logger.warn("photo.attach.rejected", { jobId, userId: user.id });
    throw new AppError("VALIDATION", "That upload couldn't be verified. Use a JPG, PNG or WebP image up to 5 MB.");
  }

  const photo = await db.$transaction(async (tx) => {
    const created = await tx.jobPhoto.create({ data: { jobId, url: verified.url, type, uploadedById: user.id } });
    await tx.auditLog.create({
      data: {
        actorId: user.id,
        action: "job.photo_added",
        entity: "Job",
        entityId: jobId,
        metadata: { jobNumber: job.jobNumber, type, format: verified.format, bytes: verified.bytes },
      },
    });
    return created;
  });
  logger.info("photo.attached", { jobId, photoId: photo.id, type, provider: uploads().name });
  return photo;
}
