import type { Metadata } from "next";
import Link from "next/link";
import { AlarmClock, CheckCircle2, Download, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { KpiCard } from "@/components/common/kpi-card";
import { ToneBadge } from "@/components/common/tone-badge";
import { JobsByStatusChart, RevenueChart } from "@/components/dashboard/charts";
import { StatusBadge } from "@/components/jobs/status-badge";
import { PageHeader } from "@/components/layout/page-header";
import { formatDayMonth, formatPaise } from "@/lib/format";
import {
  PICKUP_REMINDER_DAYS,
  getAttentionJobs,
  getDashboardKpis,
  getJobsByStatus,
  getRevenueByDay,
} from "@/lib/services/dashboard.service";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const [kpis, byStatus, revenue, attention] = await Promise.all([
    getDashboardKpis(),
    getJobsByStatus(),
    getRevenueByDay(30),
    getAttentionJobs(),
  ]);
  const revenueTotal = revenue.reduce((s, d) => s + d.paise, 0);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Dashboard"
        description="How the shop is doing today."
        actions={
          <>
            <Button variant="outline" asChild>
              <a href="/api/jobs/export" download>
                <Download aria-hidden /> Export
              </a>
            </Button>
            <Button asChild>
              <Link href="/admin/jobs/new">
                <Plus aria-hidden /> New job
              </Link>
            </Button>
          </>
        }
      />

      <section aria-label="Key metrics" className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Open jobs" value={kpis.openJobs.value} trend={kpis.openJobs.trend} trendLabel="intake vs last week" />
        <KpiCard label="Ready for pickup" value={kpis.readyForPickup.value} trend={kpis.readyForPickup.trend} />
        <KpiCard
          label="Today's revenue"
          value={formatPaise(kpis.todayRevenuePaise.value)}
          trend={kpis.todayRevenuePaise.trend}
          trendLabel="vs same day last week"
        />
        <KpiCard label="Avg repair days" value={kpis.avgRepairDays.value.toFixed(1)} trend={kpis.avgRepairDays.trend} invertTrend />
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <ChartCard
          title="Jobs by status"
          description="All jobs, in lifecycle order."
          table={
            <DataTable
              headers={["Status", "Jobs"]}
              rows={byStatus.map((r) => [r.label, String(r.count)])}
            />
          }
        >
          <JobsByStatusChart data={byStatus} />
        </ChartCard>
        <ChartCard
          title="Revenue, last 30 days"
          description={`${formatPaise(revenueTotal)} collected (cash + online).`}
          table={
            <DataTable
              headers={["Day", "Revenue"]}
              rows={revenue.filter((r) => r.paise > 0).map((r) => [formatDayMonth(r.day), formatPaise(r.paise)])}
              empty="No payments in the last 30 days."
            />
          }
        >
          <RevenueChart data={revenue} />
        </ChartCard>
      </div>

      <section className="overflow-hidden rounded-xl border bg-card shadow-card">
        <div className="border-b px-6 py-4">
          <h2 className="text-lg font-semibold text-foreground">Needs attention</h2>
          <p className="text-sm text-muted-foreground">
            Past their promised date, or ready but not collected for {PICKUP_REMINDER_DAYS}+ days.
          </p>
        </div>
        {attention.length === 0 ? (
          <p className="flex items-center gap-2 px-6 py-8 text-sm text-muted-foreground">
            <CheckCircle2 className="size-5 text-success" aria-hidden /> Nothing overdue. Nice work.
          </p>
        ) : (
          <ul className="divide-y">
            {attention.map((j) => (
              <li key={j.id}>
                <Link href={`/admin/jobs/${j.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-6 py-4 hover:bg-accent">
                  <AlarmClock className="size-5 shrink-0 text-danger" aria-hidden />
                  <div className="min-w-40 flex-1">
                    <p className="font-medium text-foreground">
                      {j.jobNumber} <span className="font-normal text-muted-foreground">· {j.device}</span>
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {j.customerName} · {j.technicianName ?? "Unassigned"}
                    </p>
                  </div>
                  <StatusBadge status={j.status} />
                  <ToneBadge tone="danger">
                    {j.reason === "past_due" ? `${j.daysLate}d overdue` : `Uncollected ${j.daysLate}d`}
                  </ToneBadge>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function ChartCard({
  title,
  description,
  table,
  children,
}: {
  title: string;
  description: string;
  table: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border bg-card p-5 shadow-card sm:p-6">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      <p className="mb-4 text-sm text-muted-foreground">{description}</p>
      <div aria-hidden>{children}</div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-muted-foreground hover:text-foreground">View as table</summary>
        <div className="mt-3">{table}</div>
      </details>
    </section>
  );
}

function DataTable({ headers, rows, empty }: { headers: [string, string]; rows: string[][]; empty?: string }) {
  if (rows.length === 0) return <p className="text-muted-foreground">{empty}</p>;
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-left text-muted-foreground">
          <th className="py-2 font-medium">{headers[0]}</th>
          <th className="py-2 text-right font-medium">{headers[1]}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([a, b]) => (
          <tr key={a} className="border-b last:border-0">
            <td className="py-2 text-foreground">{a}</td>
            <td className="py-2 text-right text-foreground tabular-nums">{b}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
