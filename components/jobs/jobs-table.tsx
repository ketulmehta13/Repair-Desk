"use client";

import { useState } from "react";
import Link from "next/link";
import { Eye } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UserAvatar } from "@/components/common/user-avatar";
import { DeviceIcon } from "@/components/jobs/device-icon";
import { JobProgress } from "@/components/jobs/job-progress";
import { StatusBadge } from "@/components/jobs/status-badge";
import { formatPhone } from "@/lib/format";
import type { DeviceType } from "@/lib/generated/prisma/enums";
import type { JobStatus } from "@/lib/jobs/status";

export interface JobsTableRow {
  id: string;
  jobNumber: string;
  deviceType: DeviceType;
  brand: string;
  model: string;
  status: JobStatus;
  customer: { name: string; phone: string };
  technician: { id: string; name: string; avatarUrl: string | null } | null;
}

export function JobsTable({ rows }: { rows: JobsTableRow[] }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const someSelected = !allSelected && rows.some((r) => selected.has(r.id));

  function toggleAll(checked: boolean) {
    setSelected(checked ? new Set(rows.map((r) => r.id)) : new Set());
  }

  function toggle(id: string, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (checked) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  return (
    <>
      {selected.size > 0 && (
        <div className="border-b bg-primary-light px-6 py-2 text-sm font-medium text-primary-light-foreground">
          {selected.size} selected
        </div>
      )}
      <Table>
        <TableHeader>
          <TableRow className="bg-accent hover:bg-accent">
            <TableHead className="w-12 pl-6">
              <Checkbox
                aria-label="Select all jobs on this page"
                checked={allSelected ? true : someSelected ? "indeterminate" : false}
                onCheckedChange={(v) => toggleAll(v === true)}
              />
            </TableHead>
            <TableHead className="text-xs font-medium text-muted-foreground">Job</TableHead>
            <TableHead className="text-xs font-medium text-muted-foreground">Customer</TableHead>
            <TableHead className="text-xs font-medium text-muted-foreground">Status</TableHead>
            <TableHead className="text-xs font-medium text-muted-foreground">Technician</TableHead>
            <TableHead className="text-xs font-medium text-muted-foreground">Progress</TableHead>
            <TableHead className="w-16 pr-6">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((job) => (
            <TableRow key={job.id} data-state={selected.has(job.id) ? "selected" : undefined}>
              <TableCell className="pl-6">
                <Checkbox
                  aria-label={`Select ${job.jobNumber}`}
                  checked={selected.has(job.id)}
                  onCheckedChange={(v) => toggle(job.id, v === true)}
                />
              </TableCell>
              <TableCell className="py-4">
                <div className="flex items-center gap-3">
                  <DeviceIcon type={job.deviceType} />
                  <div className="min-w-0">
                    <p className="font-medium text-foreground">{job.jobNumber}</p>
                    <p className="truncate text-muted-foreground">
                      {job.brand} {job.model}
                    </p>
                  </div>
                </div>
              </TableCell>
              <TableCell>
                <p className="font-medium text-foreground">{job.customer.name}</p>
                <p className="text-muted-foreground tabular-nums">{formatPhone(job.customer.phone)}</p>
              </TableCell>
              <TableCell>
                <StatusBadge status={job.status} />
              </TableCell>
              <TableCell>
                {job.technician ? (
                  <div className="flex items-center gap-2">
                    <UserAvatar name={job.technician.name} src={job.technician.avatarUrl} />
                    <span className="hidden text-secondary-foreground xl:inline">{job.technician.name}</span>
                  </div>
                ) : (
                  <span className="text-muted-foreground">Unassigned</span>
                )}
              </TableCell>
              <TableCell>
                <JobProgress status={job.status} />
              </TableCell>
              <TableCell className="pr-6">
                <Link
                  href={`/admin/jobs/${job.id}`}
                  aria-label={`View ${job.jobNumber}`}
                  title="View job"
                  className="flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground"
                >
                  <Eye className="size-4" aria-hidden />
                </Link>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}
