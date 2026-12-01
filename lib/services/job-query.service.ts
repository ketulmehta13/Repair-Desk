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

export const jobListParamsSchema = z.object({
  tab: z.enum(JOB_TABS.map((t) => t.value) as [JobTab, ...JobTab[]]).catch("all"),
  q: z.string().trim().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});

export type JobListParams = z.infer<typeof jobListParamsSchema>;

function searchWhere(q: string | undefined): Prisma.JobWhereInput {
  if (!q) return {};
  const digits = q.replace(/\D/g, "");
  return {
    OR: [
      { jobNumber: { contains: q, mode: "insensitive" } },
      { customer: { name: { contains: q, mode: "insensitive" } } },
      ...(digits.length >= 3 ? [{ customer: { phone: { contains: digits } } }] : []),
      { brand: { contains: q, mode: "insensitive" } },
      { model: { contains: q, mode: "insensitive" } },
    ],
  };
}

export async function listJobs(params: JobListParams) {
  const tab = JOB_TABS.find((t) => t.value === params.tab)!;
  const base = searchWhere(params.q);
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
    // Tab counts respect the search, so the numbers always match what a tab will show.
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
