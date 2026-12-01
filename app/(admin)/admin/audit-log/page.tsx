import type { Metadata } from "next";
import Link from "next/link";
import { History } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/common/empty-state";
import { Pagination } from "@/components/common/pagination";
import { SearchInput } from "@/components/common/search-input";
import { PageHeader } from "@/components/layout/page-header";
import { PageTabs } from "@/components/layout/page-tabs";
import { formatDateTime } from "@/lib/format";
import { auditParamsSchema, listAuditLogs } from "@/lib/services/audit.service";

export const metadata: Metadata = { title: "Audit log" };

const ENTITY_TABS = [
  { value: undefined, label: "All" },
  { value: "Job", label: "Jobs" },
  { value: "User", label: "Technicians" },
  { value: "Customer", label: "Customers" },
] as const;

/** "job.status_changed" → "Job status changed" */
const humanAction = (a: string) => {
  const s = a.replace(/[._]/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Compact, human-readable summary of the audit metadata. */
function describe(metadata: unknown): string {
  if (!metadata || typeof metadata !== "object") return "";
  const m = metadata as Record<string, unknown>;
  const parts: string[] = [];
  if (m.jobNumber) parts.push(String(m.jobNumber));
  if (m.from && m.to && typeof m.from === "string" && typeof m.to === "string" && /^[A-Z_]+$/.test(m.to)) parts.push(`${m.from} → ${m.to}`);
  if (m.paymentMethod) parts.push(`${m.paymentMethod} payment`);
  if (m.name) parts.push(String(m.name));
  if (m.type) parts.push(`${m.type} photo`);
  if (m.note) parts.push(`“${String(m.note)}”`);
  if (m.bulk) parts.push("bulk");
  return parts.join(" · ");
}

export default async function AuditLogPage({ searchParams }: PageProps<"/admin/audit-log">) {
  const raw = await searchParams;
  const params = auditParamsSchema.parse({ q: raw.q, entity: raw.entity, page: raw.page });
  const { rows, total, page, pageCount } = await listAuditLogs(params);
  const qsFor = (entity?: string) => {
    const s = new URLSearchParams();
    if (entity) s.set("entity", entity);
    if (params.q) s.set("q", params.q);
    const q = s.toString();
    return q ? `/admin/audit-log?${q}` : "/admin/audit-log";
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Audit log" description="Every change made in RepairDesk: who did it, and when. Read-only." />
      <PageTabs tabs={ENTITY_TABS.map((t) => ({ label: t.label, href: qsFor(t.value), active: params.entity === t.value }))} />
      <div className="flex justify-end">
        <SearchInput placeholder="Search action, person or RD-number" />
      </div>

      <section className="overflow-hidden rounded-xl border bg-card shadow-card">
        <div className="flex items-center gap-2 border-b px-6 py-4">
          <h2 className="text-lg font-semibold text-foreground">Activity</h2>
          <span className="rounded-full bg-primary-light px-2 py-0.5 text-xs font-medium text-primary-light-foreground">{total}</span>
        </div>
        {rows.length === 0 ? (
          <EmptyState icon={History} title="No matching activity" description="Try another search or tab." />
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow className="bg-accent hover:bg-accent">
                  <TableHead className="pl-6 text-xs font-medium text-muted-foreground">When</TableHead>
                  <TableHead className="text-xs font-medium text-muted-foreground">Who</TableHead>
                  <TableHead className="text-xs font-medium text-muted-foreground">Action</TableHead>
                  <TableHead className="pr-6 text-xs font-medium text-muted-foreground">Details</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="pl-6 whitespace-nowrap text-muted-foreground">{formatDateTime(r.createdAt)}</TableCell>
                    <TableCell>
                      {r.actor ? (
                        <>
                          <p className="font-medium text-foreground">{r.actor.name}</p>
                          <p className="text-xs text-muted-foreground">{r.actor.role === "ADMIN" ? "Admin" : "Technician"}</p>
                        </>
                      ) : (
                        <p className="text-muted-foreground">
                          {(r.metadata as Record<string, unknown> | null)?.actorType === "CUSTOMER" ? "Customer" : "System"}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="text-foreground">{humanAction(r.action)}</TableCell>
                    <TableCell className="max-w-md pr-6 text-secondary-foreground">
                      {r.entity === "Job" ? (
                        <Link href={`/admin/jobs/${r.entityId}`} className="hover:text-primary">
                          {describe(r.metadata) || "View job"}
                        </Link>
                      ) : (
                        describe(r.metadata)
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination
              page={page}
              pageCount={pageCount}
              searchParams={{ q: params.q, entity: params.entity, page: page > 1 ? String(page) : undefined }}
              basePath="/admin/audit-log"
            />
          </>
        )}
      </section>
    </div>
  );
}
