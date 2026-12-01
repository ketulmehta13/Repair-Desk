import type { Metadata } from "next";
import Link from "next/link";
import { UserCog } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/common/empty-state";
import { ToneBadge } from "@/components/common/tone-badge";
import { UserAvatar } from "@/components/common/user-avatar";
import { PageHeader } from "@/components/layout/page-header";
import { TechnicianDialog, TechnicianStatusButton } from "@/components/people/people-dialogs";
import { listTechniciansWithWorkload } from "@/lib/services/technician.service";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Technicians" };

export default async function TechniciansPage() {
  const technicians = await listTechniciansWithWorkload();
  const maxOpen = Math.max(1, ...technicians.map((t) => t.openJobs));

  return (
    <div className="space-y-6">
      <PageHeader title="Technicians" description="Who's working on what. Deactivate instead of deleting to keep history." actions={<TechnicianDialog />} />

      <section className="overflow-hidden rounded-xl border bg-card shadow-card">
        {technicians.length === 0 ? (
          <EmptyState icon={UserCog} title="No technicians yet" description="Add your first technician so jobs can be assigned." action={<TechnicianDialog />} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow className="bg-accent hover:bg-accent">
                <TableHead className="pl-6 text-xs font-medium text-muted-foreground">Technician</TableHead>
                <TableHead className="text-xs font-medium text-muted-foreground">Status</TableHead>
                <TableHead className="text-xs font-medium text-muted-foreground">Open jobs</TableHead>
                <TableHead className="hidden text-right text-xs xl:table-cell font-medium text-muted-foreground">In repair</TableHead>
                <TableHead className="hidden text-right text-xs xl:table-cell font-medium text-muted-foreground">Ready</TableHead>
                <TableHead className="text-right text-xs font-medium text-muted-foreground">Delivered (30d)</TableHead>
                <TableHead className="w-28 pr-6">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {technicians.map((t) => (
                <TableRow key={t.id} className={cn(!t.isActive && "opacity-60")}>
                  <TableCell className="py-4 pl-6">
                    <div className="flex items-center gap-3">
                      <UserAvatar name={t.name} src={t.avatarUrl} className="size-10" />
                      <div className="min-w-0">
                        <p className="font-medium text-foreground">{t.name}</p>
                        <p className="truncate text-muted-foreground">{t.email}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <ToneBadge tone={t.isActive ? "success" : "neutral"} dot>
                      {t.isActive ? "Active" : "Inactive"}
                    </ToneBadge>
                  </TableCell>
                  <TableCell>
                    <Link href={`/admin/jobs?tech=${t.id}`} className="flex min-w-28 items-center gap-3 hover:text-primary" title="See their jobs">
                      <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted" aria-hidden>
                        <span className="block h-full rounded-full bg-primary" style={{ width: `${(t.openJobs / maxOpen) * 100}%` }} />
                      </span>
                      <span className="w-6 text-right font-medium tabular-nums">{t.openJobs}</span>
                    </Link>
                  </TableCell>
                  <TableCell className="hidden text-right tabular-nums xl:table-cell">{t.byStatus.IN_REPAIR ?? 0}</TableCell>
                  <TableCell className="hidden text-right tabular-nums xl:table-cell">{t.byStatus.READY ?? 0}</TableCell>
                  <TableCell className="text-right tabular-nums">{t.completedLast30Days}</TableCell>
                  <TableCell className="pr-6">
                    <div className="flex justify-end gap-0.5">
                      <TechnicianDialog technician={t} />
                      <TechnicianStatusButton technician={t} isActive={t.isActive} openJobs={t.openJobs} />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>
    </div>
  );
}
