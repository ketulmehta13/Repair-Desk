import "server-only";
import { db as defaultDb } from "@/lib/db";
import type { Prisma, PrismaClient } from "@/lib/generated/prisma/client";
import type { PaymentWrite, TransitionCommand, TransitionJobSnapshot } from "@/lib/jobs/transitions";

export type ApplyOutcome = "applied" | "conflict";

/** Persistence port for the state machine; job.service depends on this, not on Prisma. */
export interface JobRepository {
  findForTransition(jobId: string): Promise<TransitionJobSnapshot | null>;
  /**
   * Writes the status change, timeline event, audit row and (for PAID) payment in
   * ONE transaction. Returns "conflict" if the job is no longer in `cmd.from`.
   */
  applyTransition(cmd: TransitionCommand): Promise<ApplyOutcome>;
}

export function createPrismaJobRepository(client: PrismaClient = defaultDb): JobRepository {
  return {
    async findForTransition(jobId) {
      const job = await client.job.findUnique({
        where: { id: jobId },
        select: {
          id: true,
          jobNumber: true,
          status: true,
          technicianId: true,
          customerId: true,
          quoteAmountPaise: true,
          finalAmountPaise: true,
          _count: { select: { photos: { where: { type: "AFTER" } } } },
        },
      });
      if (!job) return null;
      const { _count, ...rest } = job;
      return { ...rest, hasAfterPhoto: _count.photos > 0 };
    },

    async applyTransition(cmd) {
      return client.$transaction(async (tx) => {
        // Optimistic lock: only update if the job is still in the status we validated
        // against. Two concurrent requests can't both move RD-1042 out of READY.
        const updated = await tx.job.updateMany({
          where: { id: cmd.jobId, status: cmd.from },
          data: { ...cmd.jobUpdate, status: cmd.to },
        });
        if (updated.count === 0) return "conflict";

        await tx.jobEvent.create({ data: { jobId: cmd.jobId, ...cmd.event } });
        await tx.auditLog.create({
          data: { ...cmd.audit, metadata: cmd.audit.metadata as Prisma.InputJsonObject },
        });
        if (cmd.payment) await writePayment(tx, cmd.jobId, cmd.payment);
        return "applied";
      });
    },
  };
}

async function writePayment(tx: Prisma.TransactionClient, jobId: string, payment: PaymentWrite) {
  if (payment.kind === "cash") {
    await tx.payment.create({
      data: { jobId, method: "CASH", status: "PAID", amountPaise: payment.amountPaise, paidAt: payment.paidAt },
    });
    return;
  }

  // Online: settle the payment link created when the job became READY, if we have it.
  if (payment.razorpayPaymentLinkId) {
    const settled = await tx.payment.updateMany({
      where: { jobId, razorpayPaymentLinkId: payment.razorpayPaymentLinkId, status: { not: "PAID" } },
      data: { status: "PAID", razorpayPaymentId: payment.razorpayPaymentId, paidAt: payment.paidAt },
    });
    if (settled.count > 0) return;
  }

  await tx.payment.create({
    data: {
      jobId,
      method: "ONLINE",
      status: "PAID",
      amountPaise: payment.amountPaise,
      paidAt: payment.paidAt,
      razorpayPaymentId: payment.razorpayPaymentId,
      razorpayPaymentLinkId: payment.razorpayPaymentLinkId ?? null,
    },
  });
}
