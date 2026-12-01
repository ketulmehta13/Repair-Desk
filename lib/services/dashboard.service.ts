import "server-only";
import { db } from "@/lib/db";
import { percentChange } from "@/lib/format";
import { OPEN_JOB_STATUSES } from "@/lib/jobs/status";
import { addDays, daysBetween, startOfShopDay } from "@/lib/time";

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
