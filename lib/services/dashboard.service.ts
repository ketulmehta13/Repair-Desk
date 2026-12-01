import "server-only";
import { db } from "@/lib/db";
import { percentChange } from "@/lib/format";
import { ALL_JOB_STATUSES, JOB_STATUS_META, OPEN_JOB_STATUSES, type JobStatus } from "@/lib/jobs/status";
import { DAY_MS, addDays, daysBetween, startOfShopDay } from "@/lib/time";

// ─── Charts ─────────────────────────────────────────────────────────────────

/** Count per status in lifecycle order (zeros included so the axis is stable). */
export async function getJobsByStatus(): Promise<{ status: JobStatus; label: string; count: number }[]> {
  const groups = await db.job.groupBy({ by: ["status"], _count: { _all: true } });
  return ALL_JOB_STATUSES.map((status) => ({
    status,
    label: JOB_STATUS_META[status].label,
    count: groups.find((g) => g.status === status)?._count._all ?? 0,
  }));
}

/** Paid revenue per shop (IST) day for the last `days` days, oldest first, gaps filled with 0. */
export async function getRevenueByDay(days = 30, now: Date = new Date()): Promise<{ day: string; paise: number }[]> {
  const firstDay = addDays(startOfShopDay(now), -(days - 1));
  const payments = await db.payment.findMany({
    where: { status: "PAID", paidAt: { gte: firstDay } },
    select: { amountPaise: true, paidAt: true },
  });

  const buckets = new Map<number, number>();
  for (let i = 0; i < days; i++) buckets.set(firstDay.getTime() + i * DAY_MS, 0);
  for (const p of payments) {
    const key = startOfShopDay(p.paidAt!).getTime();
    if (buckets.has(key)) buckets.set(key, buckets.get(key)! + p.amountPaise);
  }
  return [...buckets].map(([t, paise]) => ({ day: new Date(t).toISOString(), paise }));
}

// ─── Overdue / attention list ───────────────────────────────────────────────

export const PICKUP_REMINDER_DAYS = 7;

export interface AttentionJob {
  id: string;
  jobNumber: string;
  device: string;
  status: JobStatus;
  customerName: string;
  technicianName: string | null;
  reason: "past_due" | "not_collected";
  daysLate: number;
}

/**
 * Jobs needing the admin's attention: still in the workshop past their promised
 * date, or ready but not collected for 7+ days. Most overdue first.
 */
export async function getAttentionJobs(now: Date = new Date(), limit = 8): Promise<AttentionJob[]> {
  const inWorkshop: JobStatus[] = ["RECEIVED", "DIAGNOSED", "QUOTE_SENT", "APPROVED", "IN_REPAIR"];
  const select = {
    id: true,
    jobNumber: true,
    brand: true,
    model: true,
    status: true,
    expectedReadyAt: true,
    readyAt: true,
    customer: { select: { name: true } },
    technician: { select: { name: true } },
  } as const;

  const [pastDue, uncollected] = await Promise.all([
    db.job.findMany({ where: { status: { in: inWorkshop }, expectedReadyAt: { lt: now } }, select }),
    db.job.findMany({
      where: { status: { in: ["READY", "PAID"] }, readyAt: { lt: addDays(now, -PICKUP_REMINDER_DAYS) } },
      select,
    }),
  ]);

  const toRow = (j: (typeof pastDue)[number], reason: AttentionJob["reason"], since: Date): AttentionJob => ({
    id: j.id,
    jobNumber: j.jobNumber,
    device: `${j.brand} ${j.model}`,
    status: j.status,
    customerName: j.customer.name,
    technicianName: j.technician?.name ?? null,
    reason,
    daysLate: Math.max(1, Math.floor(daysBetween(since, now))),
  });

  return [
    ...pastDue.map((j) => toRow(j, "past_due", j.expectedReadyAt!)),
    ...uncollected.map((j) => toRow(j, "not_collected", j.readyAt!)),
  ]
    .sort((a, b) => b.daysLate - a.daysLate)
    .slice(0, limit);
}

export interface Kpi {
  value: number;
  /** % change vs comparison period, or null when there's no baseline. */
  trend: number | null;
}

export interface DashboardKpis {
  openJobs: Kpi;
  readyForPickup: Kpi;
  todayRevenuePaise: Kpi;
  avgRepairDays: Kpi;
}

async function revenueBetween(from: Date, to: Date): Promise<number> {
  const agg = await db.payment.aggregate({
    _sum: { amountPaise: true },
    where: { status: "PAID", paidAt: { gte: from, lt: to } },
  });
  return agg._sum.amountPaise ?? 0;
}

async function avgRepairDaysBetween(from: Date, to: Date): Promise<number | null> {
  const jobs = await db.job.findMany({
    where: { status: "DELIVERED", deliveredAt: { gte: from, lt: to } },
    select: { createdAt: true, deliveredAt: true },
  });
  if (jobs.length === 0) return null;
  const total = jobs.reduce((sum, j) => sum + daysBetween(j.createdAt, j.deliveredAt!), 0);
  return Math.round((total / jobs.length) * 10) / 10;
}

export async function getDashboardKpis(now: Date = new Date()): Promise<DashboardKpis> {
  const today = startOfShopDay(now);
  const weekAgo = addDays(now, -7);
  const twoWeeksAgo = addDays(now, -14);

  const [
    openJobs,
    intakeThisWeek,
    intakeLastWeek,
    readyNow,
    readiedThisWeek,
    readiedLastWeek,
    revenueToday,
    revenueSameDayLastWeek,
    avgDaysThisWeek,
    avgDaysLastWeek,
  ] = await Promise.all([
    db.job.count({ where: { status: { in: [...OPEN_JOB_STATUSES] } } }),
    db.job.count({ where: { createdAt: { gte: weekAgo } } }),
    db.job.count({ where: { createdAt: { gte: twoWeeksAgo, lt: weekAgo } } }),
    db.job.count({ where: { status: { in: ["READY", "PAID"] } } }),
    db.job.count({ where: { readyAt: { gte: weekAgo } } }),
    db.job.count({ where: { readyAt: { gte: twoWeeksAgo, lt: weekAgo } } }),
    revenueBetween(today, addDays(today, 1)),
    revenueBetween(addDays(today, -7), addDays(today, -6)),
    avgRepairDaysBetween(weekAgo, now),
    avgRepairDaysBetween(twoWeeksAgo, weekAgo),
  ]);

  return {
    // Open-job and pickup trends compare weekly flow (intake / newly ready), since
    // a point-in-time count has no stored history to compare against.
    openJobs: { value: openJobs, trend: percentChange(intakeThisWeek, intakeLastWeek) },
    readyForPickup: { value: readyNow, trend: percentChange(readiedThisWeek, readiedLastWeek) },
    todayRevenuePaise: { value: revenueToday, trend: percentChange(revenueToday, revenueSameDayLastWeek) },
    avgRepairDays: {
      value: avgDaysThisWeek ?? 0,
      trend:
        avgDaysThisWeek !== null && avgDaysLastWeek !== null
          ? percentChange(avgDaysThisWeek, avgDaysLastWeek)
          : null,
    },
  };
}
