"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { Eye, Pencil, Trash2, UserPlus, X } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { UserAvatar } from "@/components/common/user-avatar";
import { useActionToast } from "@/components/common/use-action-toast";
import { DeviceIcon } from "@/components/jobs/device-icon";
import { JobProgress } from "@/components/jobs/job-progress";
import { StatusBadge } from "@/components/jobs/status-badge";
import { bulkAssignAction, transitionJobAction } from "@/lib/actions/job-actions";
import { IDLE_STATE } from "@/lib/actions/state";
import { formatPhone } from "@/lib/format";
import type { DeviceType } from "@/lib/generated/prisma/enums";
import { CLOSED_JOB_STATUSES, type JobStatus } from "@/lib/jobs/status";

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

// Mirrors the state machine: an admin may cancel only before the repair is approved.
const CANCELLABLE: readonly JobStatus[] = ["RECEIVED", "DIAGNOSED", "QUOTE_SENT"];

const actionIcon =
  "flex size-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-accent hover:text-foreground";

export function JobsTable({ rows, technicians }: { rows: JobsTableRow[]; technicians: { id: string; name: string }[] }) {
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
        <BulkBar count={selected.size} ids={[...selected]} technicians={technicians} onDone={() => setSelected(new Set())} />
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
            {/* Progress hides below xl: the status badge already conveys stage, and it avoids sideways scrolling on small laptops. */}
            <TableHead className="hidden text-xs font-medium text-muted-foreground xl:table-cell">Progress</TableHead>
            <TableHead className="w-32 pr-6">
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
                <Link href={`/admin/jobs/${job.id}`} className="group flex items-center gap-3">
                  <DeviceIcon type={job.deviceType} />
                  {/* Capped width + truncate keeps long device names from forcing a sideways scroll. */}
                  <div className="min-w-0 max-w-36 xl:max-w-56">
                    <p className="font-medium text-foreground group-hover:text-primary">{job.jobNumber}</p>
                    <p className="truncate text-muted-foreground" title={`${job.brand} ${job.model}`}>
                      {job.brand} {job.model}
                    </p>
                  </div>
                </Link>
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
                  <div className="flex items-center gap-2" title={job.technician.name}>
                    <UserAvatar name={job.technician.name} src={job.technician.avatarUrl} />
                    <span className="hidden text-secondary-foreground 2xl:inline">{job.technician.name}</span>
                  </div>
                ) : (
                  <span className="text-muted-foreground">Unassigned</span>
                )}
              </TableCell>
              <TableCell className="hidden xl:table-cell">
                <JobProgress status={job.status} />
              </TableCell>
              <TableCell className="pr-6">
                <div className="flex items-center justify-end gap-0.5">
                  <Link href={`/admin/jobs/${job.id}`} aria-label={`View ${job.jobNumber}`} title="View" className={actionIcon}>
                    <Eye className="size-4" aria-hidden />
                  </Link>
                  {!CLOSED_JOB_STATUSES.includes(job.status) && (
                    <Link href={`/admin/jobs/${job.id}/edit`} aria-label={`Edit ${job.jobNumber}`} title="Edit" className={actionIcon}>
                      <Pencil className="size-4" aria-hidden />
                    </Link>
                  )}
                  {CANCELLABLE.includes(job.status) && <CancelJobButton jobId={job.id} jobNumber={job.jobNumber} />}
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}

function BulkBar({
  count,
  ids,
  technicians,
  onDone,
}: {
  count: number;
  ids: string[];
  technicians: { id: string; name: string }[];
  onDone: () => void;
}) {
  const [technicianId, setTechnicianId] = useState("");
  const [pending, startTransition] = useTransition();

  function assign() {
    if (!technicianId) {
      toast.error("Choose a technician first.");
      return;
    }
    startTransition(async () => {
      const result = await bulkAssignAction(ids, technicianId);
      if (result.status === "success") {
        toast.success(result.message);
        onDone();
      } else if (result.status === "error") {
        toast.error(result.message);
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center gap-3 border-b bg-primary-light px-6 py-3" role="region" aria-label="Bulk actions">
      <span className="text-sm font-medium text-primary-light-foreground">{count} selected</span>
      <NativeSelect
        aria-label="Technician for selected jobs"
        value={technicianId}
        onChange={(e) => setTechnicianId(e.target.value)}
        className="w-52"
      >
        <option value="">Assign to…</option>
        {technicians.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </NativeSelect>
      <Button onClick={assign} disabled={pending} className="h-10">
        <UserPlus aria-hidden /> Assign
      </Button>
      <Button variant="ghost" onClick={onDone} className="h-10">
        <X aria-hidden /> Clear
      </Button>
    </div>
  );
}

function CancelJobButton({ jobId, jobNumber }: { jobId: string; jobNumber: string }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(transitionJobAction.bind(null, jobId, "CANCELLED"), IDLE_STATE);
  useActionToast(state, () => setOpen(false));

  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger asChild>
        <button type="button" aria-label={`Cancel ${jobNumber}`} title="Cancel job" className={`${actionIcon} hover:bg-danger-soft hover:text-danger`}>
          <Trash2 className="size-4" aria-hidden />
        </button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <form action={formAction} className="space-y-4">
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel {jobNumber}?</AlertDialogTitle>
            <AlertDialogDescription>
              The job is closed and kept for the records. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <Input name="note" placeholder="Reason (optional)" aria-label="Reason" maxLength={500} className="h-10" />
          <AlertDialogFooter>
            <AlertDialogCancel type="button">Keep job</AlertDialogCancel>
            <Button type="submit" variant="destructive" disabled={pending}>
              Cancel job
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
