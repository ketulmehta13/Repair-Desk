import "server-only";
import { z } from "zod";
import { deferAfterResponse } from "@/lib/defer";
import type { CurrentUser } from "@/lib/authz";
import { AppError } from "@/lib/errors";
import type { JobStatus } from "@/lib/generated/prisma/enums";
import { buildTransitionCommand, checkTransition, type JobActor, type TransitionInput } from "@/lib/jobs/transitions";
import { logger } from "@/lib/logger";
import { jobStatusSchema, transitionInputSchema } from "@/lib/validations/job";
import { createPrismaJobRepository, type JobRepository } from "./job.repository";
import { createJobNotifier, type JobNotifier } from "./notification.service";
import { ensurePaymentLink } from "./payment.service";

// THE single entry point for changing a job's status. Pages, server actions,
// route handlers and crons must call transitionJob(); nothing else may write
// `jobs.status`. The rules themselves are data in lib/jobs/transitions.ts.

export { getJobProgress } from "@/lib/jobs/status";
export { allowedTransitions, canActorSeeJob, type JobActor, type TransitionInput } from "@/lib/jobs/transitions";

export interface TransitionResult {
  jobId: string;
  jobNumber: string;
  from: JobStatus;
  to: JobStatus;
}

export interface JobServiceDeps {
  repo: JobRepository;
  notifier: JobNotifier;
  now?: () => Date;
  /** Runs work after the response is sent. Defaults to Next's `after()`. */
  defer?: (task: () => Promise<void>) => void;
  /** Best-effort follow-ups after commit (e.g. create the payment link once READY). */
  afterCommit?: (jobId: string, to: JobStatus) => Promise<void>;
}

export function createJobService(deps: JobServiceDeps) {
  const now = deps.now ?? (() => new Date());
  const defer = deps.defer ?? deferAfterResponse;

  async function transitionJob(
    jobId: string,
    toStatus: JobStatus,
    actor: JobActor,
    input: TransitionInput = {},
  ): Promise<TransitionResult> {
    // Callers pass user-controlled data straight through, so validate at the boundary.
    const to = jobStatusSchema.safeParse(toStatus);
    if (!to.success) throw new AppError("VALIDATION", "Unknown job status.");
    const parsed = transitionInputSchema.safeParse(input);
    if (!parsed.success) {
      throw new AppError("VALIDATION", "Please check the highlighted fields.", {
        fieldErrors: z.flattenError(parsed.error).fieldErrors,
      });
    }

    const job = await deps.repo.findForTransition(jobId);
    if (!job) throw new AppError("NOT_FOUND", "Job not found.");

    const check = checkTransition(job, to.data, actor, parsed.data);
    if (!check.ok) {
      logger.warn("job.transition.rejected", {
        jobId,
        from: job.status,
        to: to.data,
        actorType: actor.type,
        code: check.code,
      });
      throw new AppError(check.code, check.message);
    }

    const command = buildTransitionCommand(job, to.data, actor, parsed.data, now());
    const outcome = await deps.repo.applyTransition(command);
    if (outcome === "conflict") {
      throw new AppError("CONFLICT", "This job was just updated by someone else. Refresh and try again.");
    }

    logger.info("job.status_changed", {
      jobId,
      jobNumber: job.jobNumber,
      from: job.status,
      to: to.data,
      actorType: actor.type,
    });

    // Notify only after the transaction has committed; a WhatsApp failure must
    // never undo or block the status change (the notifier swallows and records errors).
    defer(() =>
      deps.notifier
        .jobStatusChanged(job.id, to.data)
        .catch((error) => logger.error("notification.unexpected", { jobId, error })),
    );
    if (deps.afterCommit) {
      const hook = deps.afterCommit;
      defer(() => hook(job.id, to.data).catch((error) => logger.error("job.after_commit_failed", { jobId, to: to.data, error })));
    }

    return { jobId: job.id, jobNumber: job.jobNumber, from: job.status, to: to.data };
  }

  return { transitionJob };
}

let defaultService: ReturnType<typeof createJobService> | undefined;

function service() {
  defaultService ??= createJobService({
    repo: createPrismaJobRepository(),
    notifier: createJobNotifier(),
    // Pre-create the payment link as soon as the job is READY, so "Pay now" is instant.
    // If this fails, the tracking page creates it on demand instead.
    afterCommit: async (jobId, to) => {
      if (to === "READY") await ensurePaymentLink(jobId);
    },
  });
  return defaultService;
}

export function transitionJob(
  jobId: string,
  toStatus: JobStatus,
  actor: JobActor,
  input?: TransitionInput,
): Promise<TransitionResult> {
  return service().transitionJob(jobId, toStatus, actor, input);
}

/** Maps the signed-in staff user to a state-machine actor. */
export function actorFromUser(user: Pick<CurrentUser, "id" | "role">): JobActor {
  return user.role === "ADMIN" ? { type: "ADMIN", userId: user.id } : { type: "TECHNICIAN", userId: user.id };
}
