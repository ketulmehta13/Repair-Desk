import type { Metadata } from "next";
import Link from "next/link";
import { AlarmClock, Camera, Inbox } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { KpiCard } from "@/components/common/kpi-card";
import { ToneBadge } from "@/components/common/tone-badge";
import { DeviceIcon } from "@/components/jobs/device-icon";
import { StatusBadge } from "@/components/jobs/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { requireRolePage } from "@/lib/authz";
import { formatDate } from "@/lib/format";
import { getTechBoard } from "@/lib/services/tech-board.service";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "My jobs" };

export default async function TechBoardPage() {
  const tech = await requireRolePage("TECHNICIAN");
  const { columns, openCount, completedThisWeek } = await getTechBoard(tech.id);
  const actionable = columns.filter((c) => ["todo", "diagnosed", "approved", "repair"].includes(c.key)).reduce((s, c) => s + c.jobs.length, 0);

  return (
    <div className="space-y-6">
      <PageHeader title="My jobs" description={`Hi ${tech.name.split(" ")[0]}, here's your bench.`} />

      <section aria-label="Summary" className="grid gap-5 sm:grid-cols-3">
        <KpiCard label="Open jobs" value={openCount} />
        <KpiCard label="Need your action" value={actionable} />
        <KpiCard label="Completed this week" value={completedThisWeek} />
      </section>

      {openCount === 0 ? (
        <section className="rounded-xl border bg-card shadow-card">
          <EmptyState icon={Inbox} title="No jobs assigned to you" description="New jobs appear here as soon as the shop admin assigns them." />
        </section>
      ) : (
        // Horizontal scroll with snap on small screens; six columns side by side on wide ones.
        // `relative` matters: it makes this the containing block for absolutely positioned
        // descendants (e.g. sr-only labels), so they're clipped here instead of widening the page.
        <div className="relative -mx-4 snap-x snap-mandatory overflow-x-auto px-4 pb-2 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
          <div className="grid auto-cols-[minmax(17rem,1fr)] grid-flow-col gap-4">
            {columns.map((col) => (
              <section key={col.key} aria-labelledby={`col-${col.key}`} className="snap-start rounded-xl border bg-muted/60 p-3">
                <header className="mb-3 px-1">
                  <div className="flex items-center justify-between gap-2">
                    <h2 id={`col-${col.key}`} className="text-sm font-semibold text-foreground">
                      {col.title}
                    </h2>
                    <span className="rounded-full bg-card px-2 py-0.5 text-xs font-medium text-secondary-foreground tabular-nums">
                      {col.jobs.length}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground">{col.hint}</p>
                </header>
                <ul className="space-y-3">
                  {col.jobs.length === 0 && <li className="rounded-lg border border-dashed px-3 py-6 text-center text-xs text-muted-foreground">Nothing here</li>}
                  {col.jobs.map((job) => (
                    <li key={job.id}>
                      <Link
                        href={`/tech/jobs/${job.id}`}
                        className={cn(
                          "block rounded-lg border bg-card p-3 shadow-card transition-colors hover:border-primary/40",
                          job.overdue && "border-danger/40",
                        )}
                      >
                        <div className="flex items-start gap-3">
                          <DeviceIcon type={job.deviceType} className="size-9" />
                          <div className="min-w-0 flex-1">
                            <p className="font-medium text-foreground">{job.jobNumber}</p>
                            <p className="truncate text-sm text-muted-foreground">
                              {job.brand} {job.model}
                            </p>
                          </div>
                        </div>
                        <p className="mt-2 line-clamp-2 text-sm text-secondary-foreground">{job.problemDescription}</p>
                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          {col.statuses.length > 1 && <StatusBadge status={job.status} />}
                          {job.overdue && (
                            <ToneBadge tone="danger" className="gap-1">
                              <AlarmClock className="size-3" aria-hidden /> Overdue
                            </ToneBadge>
                          )}
                          {job.status === "IN_REPAIR" && !job.hasAfterPhoto && (
                            <ToneBadge tone="warning" className="gap-1">
                              <Camera className="size-3" aria-hidden /> After photo needed
                            </ToneBadge>
                          )}
                          {job.expectedReadyAt && <span className="text-xs text-muted-foreground">Due {formatDate(job.expectedReadyAt)}</span>}
                        </div>
                        <p className="mt-2 truncate text-xs text-muted-foreground">{job.customer.name}</p>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
