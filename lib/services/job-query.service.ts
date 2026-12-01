import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";
import type { JobStatus } from "@/lib/jobs/status";

export const JOB_TABS = [
  { value: "all", label: "All", statuses: null },
  { value: "received", label: "Received", statuses: ["RECEIVED"] },
  { value: "in_repair", label: "In repair", statuses: ["IN_REPAIR"] },
  { value: "ready", label: "Ready", statuses: ["READY"] },
  { value: "delivered", label: "Delivered", statuses: ["DELIVERED"] },
] as const satisfies readonly { value: string; label: string; statuses: readonly JobStatus[] | null }[];

export type JobTab = (typeof JOB_TABS)[number]["value"];

export const PAGE_SIZE = 10;

const shopDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .optional()
  .catch(undefined);

export const jobListParamsSchema = z.object({
  tab: z.enum(JOB_TABS.map((t) => t.value) as [JobTab, ...JobTab[]]).catch("all"),
  q: z.string().trim().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
  /** Technician id, or "unassigned". */
  tech: z.string().trim().min(1).max(40).optional().catch(undefined),
  /** Created-on range, inclusive, in shop dates (YYYY-MM-DD). */
  from: shopDate,
  to: shopDate,
});

export type JobListParams = z.infer<typeof jobListParamsSchema>;

/** Search + technician + date filters (everything except the status tab). */
function filterWhere(params: JobListParams): Prisma.JobWhereInput {
  const and: Prisma.JobWhereInput[] = [];
  const q = params.q;
  if (q) {
    const digits = q.replace(/\D/g, "");
    and.push({
      OR: [
        { jobNumber: { contains: q, mode: "insensitive" } },
        { customer: { name: { contains: q, mode: "insensitive" } } },
        ...(digits.length >= 3 ? [{ customer: { phone: { contains: digits } } }] : []),
        { brand: { contains: q, mode: "insensitive" } },
        { model: { contains: q, mode: "insensitive" } },
      ],
    });
  }
  if (params.tech) and.push({ technicianId: params.tech === "unassigned" ? null : params.tech });
  // Dates are shop (IST) calendar days: [from 00:00, to 23:59:59.999] in +05:30.
  if (params.from) and.push({ createdAt: { gte: new Date(`${params.from}T00:00:00+05:30`) } });
  if (params.to) and.push({ createdAt: { lte: new Date(`${params.to}T23:59:59.999+05:30`) } });
  return and.length ? { AND: and } : {};
}

export async function listJobs(params: JobListParams) {
  const tab = JOB_TABS.find((t) => t.value === params.tab)!;
  const base = filterWhere(params);
  const where: Prisma.JobWhereInput = tab.statuses ? { ...base, status: { in: [...tab.statuses] } } : base;

  const [total, rows, byStatus] = await Promise.all([
    db.job.count({ where }),
    db.job.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true,
        jobNumber: true,
        deviceType: true,
        brand: true,
        model: true,
        status: true,
        createdAt: true,
        customer: { select: { name: true, phone: true } },
        technician: { select: { id: true, name: true, avatarUrl: true } },
      },
    }),
    // Tab counts respect search + filters, so the numbers always match what a tab will show.
    db.job.groupBy({ by: ["status"], where: base, _count: { _all: true } }),
  ]);

  const countFor = (statuses: readonly JobStatus[] | null) =>
    byStatus
      .filter((g) => statuses === null || statuses.includes(g.status))
      .reduce((sum, g) => sum + g._count._all, 0);

  return {
    rows,
    total,
    page: params.page,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    tabCounts: Object.fromEntries(JOB_TABS.map((t) => [t.value, countFor(t.statuses)])) as Record<JobTab, number>,
  };
}

export type JobListRow = Awaited<ReturnType<typeof listJobs>>["rows"][number];

export const EXPORT_LIMIT = 10_000;

/** Same tab/search/filters as the jobs list, unpaginated, for CSV export. */
export async function exportJobs(params: JobListParams) {
  const tab = JOB_TABS.find((t) => t.value === params.tab)!;
  const base = filterWhere(params);
  const where: Prisma.JobWhereInput = tab.statuses ? { ...base, status: { in: [...tab.statuses] } } : base;
  return db.job.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: EXPORT_LIMIT,
    select: {
      jobNumber: true,
      status: true,
      deviceType: true,
      brand: true,
      model: true,
      serialOrImei: true,
      problemDescription: true,
      quoteAmountPaise: true,
      finalAmountPaise: true,
      createdAt: true,
      expectedReadyAt: true,
      deliveredAt: true,
      customer: { select: { name: true, phone: true } },
      technician: { select: { name: true } },
      payments: { where: { status: "PAID" }, select: { amountPaise: true } },
    },
  });
}
