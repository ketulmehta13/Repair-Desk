import type { Metadata } from "next";
import Link from "next/link";
import { Download, Plus, SearchX, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/empty-state";
import { FilterChip } from "@/components/common/filter-chip";
import { Pagination } from "@/components/common/pagination";
import { SearchInput } from "@/components/common/search-input";
import { JobsTable } from "@/components/jobs/jobs-table";
import { PageHeader } from "@/components/layout/page-header";
import { PageTabs } from "@/components/layout/page-tabs";
import { JOB_TABS, jobListParamsSchema, listJobs } from "@/lib/services/job-query.service";

export const metadata: Metadata = { title: "Jobs" };

function href(params: Record<string, string | undefined>) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v) sp.set(k, v);
  const qs = sp.toString();
  return qs ? `/admin/jobs?${qs}` : "/admin/jobs";
}

export default async function JobsPage({ searchParams }: PageProps<"/admin/jobs">) {
  const raw = await searchParams;
  const params = jobListParamsSchema.parse({
    tab: raw.tab,
    q: typeof raw.q === "string" ? raw.q : undefined,
    page: raw.page,
  });
  const { rows, total, page, pageCount, tabCounts } = await listJobs(params);

  const tabParam = params.tab === "all" ? undefined : params.tab;
  const current = { tab: tabParam, q: params.q, page: page > 1 ? String(page) : undefined };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Jobs"
        description="Every device in the shop, from drop-off to pickup."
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

      <PageTabs
        tabs={JOB_TABS.map((t) => ({
          label: t.label,
          count: tabCounts[t.value],
          active: params.tab === t.value,
          href: href({ tab: t.value === "all" ? undefined : t.value, q: params.q }),
        }))}
      />

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {params.q && <FilterChip label="Search" value={params.q} removeHref={href({ tab: tabParam })} />}
        </div>
        <SearchInput placeholder="Search job no., customer, phone" />
      </div>

      <section className="overflow-hidden rounded-xl border bg-card shadow-card">
        <div className="flex items-center gap-2 border-b px-6 py-4">
          <h2 className="text-lg font-semibold text-foreground">All jobs</h2>
          <span className="rounded-full bg-primary-light px-2 py-0.5 text-xs font-medium text-primary-light-foreground">
            {total} {total === 1 ? "job" : "jobs"}
          </span>
        </div>

        {rows.length > 0 ? (
          <>
            <JobsTable rows={rows} />
            <Pagination page={page} pageCount={pageCount} searchParams={current} basePath="/admin/jobs" />
          </>
        ) : params.q ? (
          <EmptyState
            icon={SearchX}
            title="No jobs match your search"
            description={`Nothing found for "${params.q}". Try a job number, customer name or phone.`}
            action={
              <Button variant="outline" asChild>
                <Link href={href({ tab: tabParam })}>Clear search</Link>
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
