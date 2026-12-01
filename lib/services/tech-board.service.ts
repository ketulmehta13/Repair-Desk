import "server-only";
import { db } from "@/lib/db";
import type { JobStatus } from "@/lib/jobs/status";
import { addDays } from "@/lib/time";

/** Kanban columns for a technician, in the order work flows through the bench. */
export const TECH_COLUMNS = [
  { key: "todo", title: "To diagnose", statuses: ["RECEIVED"], hint: "Inspect and record what's wrong" },
  { key: "diagnosed", title: "Diagnosed", statuses: ["DIAGNOSED"], hint: "Send the quote" },
  { key: "waiting", title: "Waiting on customer", statuses: ["QUOTE_SENT"], hint: "Quote sent; nothing to do" },
  { key: "approved", title: "Approved", statuses: ["APPROVED"], hint: "Start the repair" },
  { key: "repair", title: "In repair", statuses: ["IN_REPAIR"], hint: "Add an after photo, then mark ready" },
  { key: "ready", title: "Ready for pickup", statuses: ["READY", "PAID"], hint: "Waiting for collection" },
] as const satisfies readonly { key: string; title: string; statuses: readonly JobStatus[]; hint: string }[];

const OPEN = TECH_COLUMNS.flatMap((c) => c.statuses);

/** Only jobs assigned to this technician — the board can't show anyone else's work. */
export async function getTechBoard(technicianId: string, now = new Date()) {
  const [open, completed] = await Promise.all([
    db.job.findMany({
      where: { technicianId, status: { in: [...OPEN] } },
      orderBy: [{ expectedReadyAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
      select: {
        id: true,
        jobNumber: true,
        deviceType: true,
        brand: true,
        model: true,
        status: true,
        problemDescription: true,
        expectedReadyAt: true,
        customer: { select: { name: true } },
        _count: { select: { photos: { where: { type: "AFTER" } } } },
      },
    }),
    db.job.count({
      where: { technicianId, status: { in: ["DELIVERED", "RETURNED"] }, updatedAt: { gte: addDays(now, -7) } },
    }),
  ]);

  const columns = TECH_COLUMNS.map((col) => ({
    ...col,
    jobs: open
      .filter((j) => (col.statuses as readonly JobStatus[]).includes(j.status))
      .map(({ _count, ...j }) => ({ ...j, hasAfterPhoto: _count.photos > 0, overdue: !!j.expectedReadyAt && j.expectedReadyAt < now && !["READY", "PAID"].includes(j.status) })),
  }));

  return { columns, openCount: open.length, completedThisWeek: completed };
}

export type TechBoardJob = Awaited<ReturnType<typeof getTechBoard>>["columns"][number]["jobs"][number];
