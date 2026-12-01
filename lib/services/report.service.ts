import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import { toShopDateInput } from "@/lib/format";
import type { Prisma } from "@/lib/generated/prisma/client";
import { DAY_MS, addDays, daysBetween, startOfShopDay } from "@/lib/time";

const MAX_RANGE_DAYS = 366;
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** Inclusive shop-date range; defaults to the last 30 days. Invalid input falls back safely. */
export function parseReportRange(raw: { from?: unknown; to?: unknown }, now: Date = new Date()) {
  const today = toShopDateInput(now);
  const to = dateStr.safeParse(raw.to).success ? (raw.to as string) : today;
  let from = dateStr.safeParse(raw.from).success ? (raw.from as string) : toShopDateInput(addDays(now, -29));
  if (from > to) from = to;
  const start = new Date(`${from}T00:00:00+05:30`);
  const end = new Date(`${to}T23:59:59.999+05:30`);
  if (daysBetween(start, end) > MAX_RANGE_DAYS) {
    from = toShopDateInput(addDays(end, -(MAX_RANGE_DAYS - 1)));
    return { from, to, start: new Date(`${from}T00:00:00+05:30`), end };
  }
  return { from, to, start, end };
}

export type ReportRange = ReturnType<typeof parseReportRange>;

export async function revenueReport(range: ReportRange) {
  const payments = await db.payment.findMany({
    where: { status: "PAID", paidAt: { gte: range.start, lte: range.end } },
    select: { amountPaise: true, method: true, paidAt: true },
  });

  const days = new Map<number, { cash: number; online: number; count: number }>();
  for (let t = startOfShopDay(range.start).getTime(); t <= range.end.getTime(); t += DAY_MS) {
    days.set(t, { cash: 0, online: 0, count: 0 });
  }
  for (const p of payments) {
    const bucket = days.get(startOfShopDay(p.paidAt!).getTime());
    if (!bucket) continue;
    if (p.method === "CASH") bucket.cash += p.amountPaise;
    else bucket.online += p.amountPaise;
    bucket.count += 1;
  }

  const rows = [...days].map(([t, v]) => ({ day: toShopDateInput(new Date(t)), ...v, total: v.cash + v.online }));
  return {
    rows,
    totals: rows.reduce(
      (acc, r) => ({ cash: acc.cash + r.cash, online: acc.online + r.online, total: acc.total + r.total, count: acc.count + r.count }),
      { cash: 0, online: 0, total: 0, count: 0 },
    ),
  };
}

export async function technicianReport(range: ReportRange) {
  const deliveredInRange: Prisma.JobWhereInput = { status: "DELIVERED", deliveredAt: { gte: range.start, lte: range.end } };
  const [techs, delivered, open] = await Promise.all([
    db.user.findMany({ where: { role: "TECHNICIAN" }, orderBy: [{ isActive: "desc" }, { name: "asc" }], select: { id: true, name: true, isActive: true } }),
    db.job.findMany({
      where: { ...deliveredInRange, technicianId: { not: null } },
      select: { technicianId: true, createdAt: true, deliveredAt: true, payments: { where: { status: "PAID" }, select: { amountPaise: true } } },
    }),
    db.job.groupBy({
      by: ["technicianId"],
      where: { technicianId: { not: null }, status: { notIn: ["DELIVERED", "RETURNED", "CANCELLED"] } },
      _count: { _all: true },
    }),
  ]);

  return techs.map((t) => {
    const mine = delivered.filter((j) => j.technicianId === t.id);
    const totalDays = mine.reduce((s, j) => s + daysBetween(j.createdAt, j.deliveredAt!), 0);
    return {
      id: t.id,
      name: t.name,
      isActive: t.isActive,
      completed: mine.length,
      revenuePaise: mine.reduce((s, j) => s + j.payments.reduce((a, p) => a + p.amountPaise, 0), 0),
      avgRepairDays: mine.length ? Math.round((totalDays / mine.length) * 10) / 10 : null,
      openNow: open.find((g) => g.technicianId === t.id)?._count._all ?? 0,
    };
  });
}
