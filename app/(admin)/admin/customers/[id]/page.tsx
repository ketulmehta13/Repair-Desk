import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Mail, Phone, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { KpiCard } from "@/components/common/kpi-card";
import { UserAvatar } from "@/components/common/user-avatar";
import { DeviceIcon } from "@/components/jobs/device-icon";
import { StatusBadge } from "@/components/jobs/status-badge";
import { EditCustomerDialog } from "@/components/people/people-dialogs";
import { db } from "@/lib/db";
import { formatDate, formatPaise, formatPhone } from "@/lib/format";
import { OPEN_JOB_STATUSES } from "@/lib/jobs/status";
import { getCustomerDetail } from "@/lib/services/customer.service";

export async function generateMetadata({ params }: PageProps<"/admin/customers/[id]">): Promise<Metadata> {
  const { id } = await params;
  const c = await db.customer.findUnique({ where: { id }, select: { name: true } });
  return { title: c?.name ?? "Customer not found" };
}

export default async function CustomerDetailPage({ params }: PageProps<"/admin/customers/[id]">) {
  const { id } = await params;
  const customer = await getCustomerDetail(id);
  if (!customer) notFound();

  const openJobs = customer.jobs.filter((j) => OPEN_JOB_STATUSES.includes(j.status)).length;

  return (
    <div className="space-y-6">
      <Link href="/admin/customers" className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> Customers
      </Link>

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-center gap-4">
          <UserAvatar name={customer.name} className="size-14 text-base" />
          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">{customer.name}</h1>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
              <a href={`tel:+91${customer.phone}`} className="inline-flex items-center gap-1.5 hover:text-primary">
                <Phone className="size-4" aria-hidden /> {formatPhone(customer.phone)}
              </a>
              {customer.email && (
                <a href={`mailto:${customer.email}`} className="inline-flex items-center gap-1.5 hover:text-primary">
                  <Mail className="size-4" aria-hidden /> {customer.email}
                </a>
              )}
              <span>Customer since {formatDate(customer.createdAt)}</span>
            </div>
          </div>
        </div>
        <div className="flex gap-3">
          <EditCustomerDialog customer={customer} />
          <Button asChild>
            <Link href="/admin/jobs/new">
              <Plus aria-hidden /> New job
            </Link>
          </Button>
        </div>
      </div>

      <section aria-label="Customer totals" className="grid gap-5 sm:grid-cols-3">
        <KpiCard label="Total jobs" value={customer.jobs.length} />
        <KpiCard label="Open jobs" value={openJobs} />
        <KpiCard label="Total spent" value={formatPaise(customer.totalSpentPaise)} />
      </section>

      <section className="overflow-hidden rounded-xl border bg-card shadow-card">
        <div className="border-b px-6 py-4">
          <h2 className="text-lg font-semibold text-foreground">Job history</h2>
        </div>
        {customer.jobs.length === 0 ? (
          <p className="px-6 py-8 text-sm text-muted-foreground">No jobs yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-accent hover:bg-accent">
                <TableHead className="pl-6 text-xs font-medium text-muted-foreground">Job</TableHead>
                <TableHead className="text-xs font-medium text-muted-foreground">Status</TableHead>
                <TableHead className="text-xs font-medium text-muted-foreground">Technician</TableHead>
                <TableHead className="text-right text-xs font-medium text-muted-foreground">Paid</TableHead>
                <TableHead className="pr-6 text-xs font-medium text-muted-foreground">Received</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {customer.jobs.map((j) => (
                <TableRow key={j.id}>
                  <TableCell className="py-4 pl-6">
                    <Link href={`/admin/jobs/${j.id}`} className="group flex items-center gap-3">
                      <DeviceIcon type={j.deviceType} />
                      <div>
                        <p className="font-medium text-foreground group-hover:text-primary">{j.jobNumber}</p>
                        <p className="text-muted-foreground">
                          {j.brand} {j.model}
                        </p>
                      </div>
                    </Link>
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={j.status} />
                  </TableCell>
                  <TableCell className="text-secondary-foreground">{j.technician?.name ?? "Unassigned"}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatPaise(j.payments.reduce((s, p) => s + p.amountPaise, 0))}
                  </TableCell>
                  <TableCell className="pr-6 text-muted-foreground">{formatDate(j.createdAt)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
