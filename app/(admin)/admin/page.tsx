import type { Metadata } from "next";
import Link from "next/link";
import { BarChart3, Download, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/empty-state";
import { KpiCard } from "@/components/common/kpi-card";
import { PageHeader } from "@/components/layout/page-header";
import { formatPaise } from "@/lib/format";
import { getDashboardKpis } from "@/lib/services/dashboard.service";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage() {
  const kpis = await getDashboardKpis();

  return (
    <div className="space-y-8">
      <PageHeader
        title="Dashboard"
        description="How the shop is doing today."
        actions={
          <>
            <Button variant="outline" disabled title="CSV export arrives in phase 7">
              <Download aria-hidden /> Export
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
        <KpiCard
          label="Avg repair days"
          value={kpis.avgRepairDays.value.toFixed(1)}
          trend={kpis.avgRepairDays.trend}
          invertTrend
        />
      </section>

      <section className="rounded-xl border bg-card shadow-card">
        <EmptyState
          icon={BarChart3}
          title="Charts and overdue jobs are coming in phase 3"
          description="Jobs by status, revenue for the last 30 days and the overdue list will live here."
          action={
            <Button asChild>
              <Link href="/admin/jobs">Go to jobs</Link>
            </Button>
          }
        />
      </section>
    </div>
  );
}
