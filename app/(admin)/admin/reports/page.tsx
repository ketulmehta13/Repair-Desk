import type { Metadata } from "next";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { KpiCard } from "@/components/common/kpi-card";
import { ToneBadge } from "@/components/common/tone-badge";
import { PageHeader } from "@/components/layout/page-header";
import { formatDayMonth, formatPaise } from "@/lib/format";
import { parseReportRange, revenueReport, technicianReport } from "@/lib/services/report.service";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage({ searchParams }: PageProps<"/admin/reports">) {
  const sp = await searchParams;
  const range = parseReportRange({ from: sp.from, to: sp.to });
  const [revenue, techs] = await Promise.all([revenueReport(range), technicianReport(range)]);
  const qs = `from=${range.from}&to=${range.to}`;
  const daysWithRevenue = revenue.rows.filter((r) => r.total > 0);

  return (
    <div className="space-y-6">
      <PageHeader title="Reports" description="Revenue and technician performance for any date range (shop time)." />

      {/* Plain GET form: the range lives in the URL, so reports are shareable and bookmarkable. */}
      <form method="get" className="flex flex-wrap items-end gap-3 rounded-xl border bg-card p-4 shadow-card">
        <label className="space-y-1.5 text-sm">
          <span className="font-medium text-secondary-foreground">From</span>
          <Input type="date" name="from" defaultValue={range.from} className="h-10" />
        </label>
        <label className="space-y-1.5 text-sm">
          <span className="font-medium text-secondary-foreground">To</span>
          <Input type="date" name="to" defaultValue={range.to} className="h-10" />
        </label>
        <Button type="submit" className="h-10">
          Apply
        </Button>
      </form>

      <section aria-label="Totals" className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Revenue" value={formatPaise(revenue.totals.total)} />
        <KpiCard label="Online" value={formatPaise(revenue.totals.online)} />
        <KpiCard label="Cash" value={formatPaise(revenue.totals.cash)} />
        <KpiCard label="Payments" value={revenue.totals.count} />
      </section>

      <section className="overflow-hidden rounded-xl border bg-card shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Revenue by day</h2>
            <p className="text-sm text-muted-foreground">Days with payments only. The CSV includes every day.</p>
          </div>
          <Button variant="outline" asChild>
            <a href={`/api/reports/revenue?${qs}`} download>
              <Download aria-hidden /> CSV
            </a>
          </Button>
        </div>
        {daysWithRevenue.length === 0 ? (
          <p className="px-6 py-8 text-sm text-muted-foreground">No payments in this range.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-accent hover:bg-accent">
                <TableHead className="pl-6 text-xs font-medium text-muted-foreground">Day</TableHead>
                <TableHead className="text-right text-xs font-medium text-muted-foreground">Payments</TableHead>
                <TableHead className="text-right text-xs font-medium text-muted-foreground">Cash</TableHead>
                <TableHead className="text-right text-xs font-medium text-muted-foreground">Online</TableHead>
                <TableHead className="pr-6 text-right text-xs font-medium text-muted-foreground">Total</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {daysWithRevenue.map((r) => (
                <TableRow key={r.day}>
                  <TableCell className="pl-6">{formatDayMonth(`${r.day}T12:00:00+05:30`)}</TableCell>
                  <TableCell className="text-right tabular-nums">{r.count}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatPaise(r.cash)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatPaise(r.online)}</TableCell>
                  <TableCell className="pr-6 text-right font-medium tabular-nums">{formatPaise(r.total)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell className="pl-6 font-semibold">Total</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{revenue.totals.count}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatPaise(revenue.totals.cash)}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatPaise(revenue.totals.online)}</TableCell>
                <TableCell className="pr-6 text-right font-semibold tabular-nums">{formatPaise(revenue.totals.total)}</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        )}
      </section>

      <section className="overflow-hidden rounded-xl border bg-card shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-foreground">Jobs completed per technician</h2>
            <p className="text-sm text-muted-foreground">Delivered within the range.</p>
          </div>
          <Button variant="outline" asChild>
            <a href={`/api/reports/technicians?${qs}`} download>
              <Download aria-hidden /> CSV
            </a>
          </Button>
        </div>
        <Table>
          <TableHeader>
            <TableRow className="bg-accent hover:bg-accent">
              <TableHead className="pl-6 text-xs font-medium text-muted-foreground">Technician</TableHead>
              <TableHead className="text-right text-xs font-medium text-muted-foreground">Completed</TableHead>
              <TableHead className="text-right text-xs font-medium text-muted-foreground">Revenue</TableHead>
              <TableHead className="text-right text-xs font-medium text-muted-foreground">Avg repair days</TableHead>
              <TableHead className="pr-6 text-right text-xs font-medium text-muted-foreground">Open now</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {techs.map((t) => (
              <TableRow key={t.id}>
                <TableCell className="pl-6">
                  <span className="font-medium text-foreground">{t.name}</span>
                  {!t.isActive && (
                    <ToneBadge tone="neutral" className="ml-2">
                      Inactive
                    </ToneBadge>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">{t.completed}</TableCell>
                <TableCell className="text-right tabular-nums">{formatPaise(t.revenuePaise)}</TableCell>
                <TableCell className="text-right tabular-nums">{t.avgRepairDays?.toFixed(1) ?? "—"}</TableCell>
                <TableCell className="pr-6 text-right tabular-nums">{t.openNow}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
