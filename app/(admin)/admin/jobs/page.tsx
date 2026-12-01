import type { Metadata } from "next";
import Link from "next/link";
import { Download, Plus, SearchX, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/empty-state";
import { FilterChip } from "@/components/common/filter-chip";
import { Pagination } from "@/components/common/pagination";
import { SearchInput } from "@/components/common/search-input";
import { JobsFilters } from "@/components/jobs/jobs-filters";
import { JobsTable } from "@/components/jobs/jobs-table";
import { PageHeader } from "@/components/layout/page-header";
import { PageTabs } from "@/components/layout/page-tabs";
import { formatDate } from "@/lib/format";
import { JOB_TABS, jobListParamsSchema, listJobs } from "@/lib/services/job-query.service";
import { listActiveTechnicians } from "@/lib/services/technician.service";
import { db } from "@/lib/db";

export const metadata: Metadata = { title: "Jobs" };

type Params = Record<string, string | undefined>;

function href(params: Params) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  const qs = sp.toString();
  return qs ? `/admin/jobs?${qs}` : "/admin/jobs";
}

const str = (v: string | string[] | undefined) => (typeof v === "string" ? v : undefined);

export default async function JobsPage({ searchParams }: PageProps<"/admin/jobs">) {
  const raw = await searchParams;
  const params = jobListParamsSchema.parse({
    tab: raw.tab,
    q: str(raw.q),
    page: raw.page,
    tech: str(raw.tech),
    from: str(raw.from),
    to: str(raw.to),
  });

  const [{ rows, total, page, pageCount, tabCounts }, technicians] = await Promise.all([listJobs(params), listActiveTechnicians()]);

  // The chip label needs the technician's name even if they've since been deactivated.
  const filteredTech =
    params.tech && params.tech !== "unassigned"
      ? (technicians.find((t) => t.id === params.tech) ??
        (await db.user.findUnique({ where: { id: params.tech }, select: { id: true, name: true } })))
      : null;

  const tabParam = params.tab === "all" ? undefined : params.tab;
  // Everything except the tab and page — kept when switching tabs or removing a single chip.
  const filters: Params = { q: params.q, tech: params.tech, from: params.from, to: params.to };
  const current: Params = { tab: tabParam, ...filters, page: page > 1 ? String(page) : undefined };
  const without = (key: keyof typeof filters) => href({ tab: tabParam, ...filters, [key]: undefined });

  const chips = [
    params.tech && {
      key: "tech",
      label: "Technician",
      value: params.tech === "unassigned" ? "Unassigned" : (filteredTech?.name ?? "Unknown"),
      removeHref: without("tech"),
    },
    params.from && { key: "from", label: "From", value: formatDate(`${params.from}T12:00:00+05:30`), removeHref: without("from") },
    params.to && { key: "to", label: "To", value: formatDate(`${params.to}T12:00:00+05:30`), removeHref: without("to") },
    params.q && { key: "q", label: "Search", value: params.q, removeHref: without("q") },
  ].filter(Boolean) as { key: string; label: string; value: string; removeHref: string }[];

  const hasFilters = chips.length > 0;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Jobs"
        description="Every device in the shop, from drop-off to pickup."
        actions={
          <>
            <Button variant="outline" asChild>
              {/* Same tab + filters as on screen, so the CSV matches what the admin sees. */}
              <a href={href({ tab: tabParam, ...filters }).replace("/admin/jobs", "/api/jobs/export")} download>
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

      <PageTabs
        tabs={JOB_TABS.map((t) => ({
          label: t.label,
          count: tabCounts[t.value],
          active: params.tab === t.value,
          href: href({ tab: t.value === "all" ? undefined : t.value, ...filters }),
        }))}
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {chips.map((c) => (
            <FilterChip key={c.key} label={c.label} value={c.value} removeHref={c.removeHref} />
          ))}
          <JobsFilters
            technicians={technicians}
            current={{ tab: tabParam, q: params.q, tech: params.tech, from: params.from, to: params.to }}
            activeCount={[params.tech, params.from, params.to].filter(Boolean).length}
          />
        </div>
        <SearchInput placeholder="Search job no., customer, phone" />
      </div>

      <section className="overflow-hidden rounded-xl border bg-card shadow-card">
        <div className="flex items-center gap-2 border-b px-6 py-4">
          <h2 className="text-lg font-semibold text-foreground">{JOB_TABS.find((t) => t.value === params.tab)!.label} jobs</h2>
          <span className="rounded-full bg-primary-light px-2 py-0.5 text-xs font-medium text-primary-light-foreground">
            {total} {total === 1 ? "job" : "jobs"}
          </span>
        </div>

        {rows.length > 0 ? (
          <>
            <JobsTable rows={rows} technicians={technicians} />
            <Pagination page={page} pageCount={pageCount} searchParams={current} basePath="/admin/jobs" />
          </>
        ) : hasFilters ? (
          <EmptyState
            icon={SearchX}
            title="No jobs match these filters"
            description="Try removing a filter or searching by job number, customer name or phone."
            action={
              <Button variant="outline" asChild>
                <Link href={href({ tab: tabParam })}>Clear filters</Link>
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={Wrench}
            title="No jobs here yet"
            description="Create a job card when a customer drops off a device."
            action={
              <Button asChild>
                <Link href="/admin/jobs/new">
                  <Plus aria-hidden /> New job
                </Link>
              </Button>
            }
          />
        )}
      </section>
    </div>
  );
}
