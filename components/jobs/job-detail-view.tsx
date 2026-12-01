import Link from "next/link";
import { ArrowLeft, CheckCircle2, ExternalLink, ImageOff, Pencil, Phone, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/common/copy-button";
import { ToneBadge } from "@/components/common/tone-badge";
import { UserAvatar } from "@/components/common/user-avatar";
import { AssignTechnician } from "@/components/jobs/assign-technician";
import { DEVICE_LABELS, DeviceIcon } from "@/components/jobs/device-icon";
import { JobActions } from "@/components/jobs/job-actions";
import { JobProgress } from "@/components/jobs/job-progress";
import { PhotoUploader } from "@/components/jobs/photo-uploader";
import { StatusBadge } from "@/components/jobs/status-badge";
import { StatusTimeline } from "@/components/jobs/status-timeline";
import { formatDate, formatDateTime, formatPaise, formatPhone } from "@/lib/format";
import { CLOSED_JOB_STATUSES } from "@/lib/jobs/status";
import type { JobDetail } from "@/lib/services/job-detail.service";
import { cn } from "@/lib/utils";

interface JobDetailViewProps {
  job: JobDetail;
  viewer: "ADMIN" | "TECHNICIAN";
  /** Admin only: active technicians for reassignment. */
  technicians?: { id: string; name: string }[];
  backHref: string;
  backLabel: string;
  banner?: string;
}

/**
 * The job page body, shared by admins and technicians. What each viewer can *do*
 * comes from job.allowed (computed server-side by the state machine); admin-only
 * controls (edit, slip, reassignment, payment history) are simply not rendered for technicians.
 */
export function JobDetailView({ job, viewer, technicians = [], backHref, backLabel, banner }: JobDetailViewProps) {
  const isAdmin = viewer === "ADMIN";
  const closed = CLOSED_JOB_STATUSES.includes(job.status);
  const overdue = !closed && job.expectedReadyAt && job.expectedReadyAt < new Date() && !["READY", "PAID"].includes(job.status);
  // Photos can be added while the device is in the shop; AFTER photos only once repair has started.
  const canUpload = !closed && job.status !== "PAID";
  const canUploadAfter = ["IN_REPAIR", "READY"].includes(job.status);

  return (
    <div className="space-y-6">
      <Link href={backHref} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> {backLabel}
      </Link>

      {banner && (
        <div role="status" className="flex items-center gap-2 rounded-lg bg-success-soft px-4 py-3 text-sm font-medium text-success">
          <CheckCircle2 className="size-4" aria-hidden /> {banner}
        </div>
      )}

      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-4">
          <DeviceIcon type={job.deviceType} className="size-12" />
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="text-2xl font-semibold tracking-tight text-foreground">{job.jobNumber}</h1>
              <StatusBadge status={job.status} />
              {overdue && <ToneBadge tone="danger">Overdue</ToneBadge>}
            </div>
            <p className="text-sm text-muted-foreground">
              {job.brand} {job.model} · {DEVICE_LABELS[job.deviceType]} · received {formatDate(job.createdAt)}
            </p>
          </div>
        </div>
        {isAdmin && (
          <div className="flex shrink-0 gap-3">
            <Button variant="outline" asChild>
              <Link href={`/admin/jobs/${job.id}/slip`}>
                <Printer aria-hidden /> Job slip
              </Link>
            </Button>
            {!closed && (
              <Button variant="outline" asChild>
                <Link href={`/admin/jobs/${job.id}/edit`}>
                  <Pencil aria-hidden /> Edit
                </Link>
              </Button>
            )}
          </div>
        )}
      </div>

      <JobProgress status={job.status} className="max-w-md" />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Actions" description={closed ? "This job is closed." : "Only the steps allowed right now are shown."}>
            <JobActions
              jobId={job.id}
              jobNumber={job.jobNumber}
              allowed={job.allowed}
              payablePaise={job.payablePaise}
              hasAfterPhoto={job.hasAfterPhoto}
            />
          </Card>

          <Card title="Device & problem">
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <Item label="Problem" className="sm:col-span-2">
                {job.problemDescription}
              </Item>
              <Item label="Serial / IMEI">{job.serialOrImei ?? "—"}</Item>
              <Item label="Accessories received">{job.accessoriesReceived ?? "None"}</Item>
              <Item label="Expected ready by">
                <span className={cn(overdue && "font-medium text-danger")}>{job.expectedReadyAt ? formatDate(job.expectedReadyAt) : "Not set"}</span>
              </Item>
              <Item label="Last updated">{formatDateTime(job.updatedAt)}</Item>
            </dl>
          </Card>

          <Card title="Diagnosis & quote">
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <Item label="Diagnosis" className="sm:col-span-2">
                {job.diagnosisNotes ?? <span className="text-muted-foreground">Not diagnosed yet</span>}
              </Item>
              <Item label="Quote">{job.quoteAmountPaise !== null ? formatPaise(job.quoteAmountPaise) : "—"}</Item>
              <Item label="Quote sent">{job.quoteSentAt ? formatDateTime(job.quoteSentAt) : "—"}</Item>
              {job.diagnosisFeePaise !== null && <Item label="Diagnosis fee">{formatPaise(job.diagnosisFeePaise)}</Item>}
            </dl>
          </Card>

          <Card title="Photos" description="Before and after the repair. JPG, PNG or WebP up to 5 MB.">
            {job.photos.length === 0 ? (
              <div className="mb-4 flex items-center gap-3 rounded-lg border border-dashed px-4 py-6 text-sm text-muted-foreground">
                <ImageOff className="size-5" aria-hidden /> No photos yet.
              </div>
            ) : (
              <ul className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-3">
                {job.photos.map((p) => (
                  <li key={p.id} className="space-y-2">
                    <a href={p.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg border bg-muted">
                      {/* eslint-disable-next-line @next/next/no-img-element -- remote user uploads; sizes unknown */}
                      <img src={p.url} alt={`${p.type === "BEFORE" ? "Before" : "After"} repair photo`} loading="lazy" className="aspect-[4/3] w-full object-cover" />
                    </a>
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <ToneBadge tone={p.type === "AFTER" ? "success" : "neutral"}>{p.type === "AFTER" ? "After" : "Before"}</ToneBadge>
                      <span className="truncate">{p.uploadedBy.name}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {/* Keyed on allowAfter: when the repair starts, the uploader remounts and defaults
                to "After repair" instead of keeping the "Before" choice from page load. */}
            {canUpload && <PhotoUploader key={String(canUploadAfter)} jobId={job.id} allowAfter={canUploadAfter} />}
          </Card>

          <Card title="Timeline">
            <StatusTimeline entries={job.timeline} />
          </Card>
        </div>

        <div className="space-y-6">
          <Card title="Customer">
            <div className="space-y-3">
              {isAdmin ? (
                <Link href={`/admin/customers/${job.customer.id}`} className="font-medium text-foreground hover:text-primary">
                  {job.customer.name}
                </Link>
              ) : (
                <p className="font-medium text-foreground">{job.customer.name}</p>
              )}
              <a href={`tel:+91${job.customer.phone}`} className="flex items-center gap-2 text-sm text-secondary-foreground hover:text-primary">
                <Phone className="size-4" aria-hidden /> {formatPhone(job.customer.phone)}
              </a>
              {isAdmin && job.customer.email && <p className="text-sm break-all text-muted-foreground">{job.customer.email}</p>}
              {isAdmin && (
                <div className="space-y-2 border-t pt-3">
                  <p className="text-xs font-medium text-muted-foreground">Tracking link</p>
                  <div className="flex flex-wrap gap-2">
                    <CopyButton value={job.trackingUrl} label="Copy link" />
                    <Button variant="outline" size="sm" asChild>
                      <a href={job.trackingUrl} target="_blank" rel="noopener noreferrer">
                        <ExternalLink aria-hidden /> Open
                      </a>
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </Card>

          {isAdmin && (
            <Card title="Technician">
              {job.technician ? (
                <div className="mb-4 flex items-center gap-3">
                  <UserAvatar name={job.technician.name} src={job.technician.avatarUrl} className="size-10" />
                  <div className="min-w-0">
                    <p className="truncate font-medium text-foreground">{job.technician.name}</p>
                    <p className="truncate text-sm text-muted-foreground">
                      {job.technician.isActive ? job.technician.email : "Deactivated: please reassign"}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="mb-4 text-sm text-muted-foreground">No technician assigned yet.</p>
              )}
              {!closed && <AssignTechnician jobId={job.id} currentId={job.technicianId} technicians={technicians} />}
            </Card>
          )}

          <Card title="Payment">
            <dl className="space-y-3">
              <Row label="Amount due">{job.payablePaise !== null ? formatPaise(job.payablePaise) : "—"}</Row>
              <Row label="Paid">{formatPaise(job.paidPaise)}</Row>
            </dl>
            {isAdmin && job.payments.length > 0 && (
              <ul className="mt-4 space-y-3 border-t pt-4">
                {job.payments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-2 text-sm">
                    <div>
                      <p className="font-medium text-foreground">{formatPaise(p.amountPaise)}</p>
                      <p className="text-muted-foreground">
                        {p.method === "CASH" ? "Cash" : "Online"} · {formatDateTime(p.paidAt ?? p.createdAt)}
                      </p>
                    </div>
                    <ToneBadge tone={p.status === "PAID" ? "success" : p.status === "FAILED" ? "danger" : "warning"} dot>
                      {p.status === "PAID" ? "Paid" : p.status === "FAILED" ? "Failed" : "Link sent"}
                    </ToneBadge>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {isAdmin && (
            <Card title="WhatsApp messages">
              {job.notifications.length === 0 ? (
                <p className="text-sm text-muted-foreground">No messages sent yet.</p>
              ) : (
                <ul className="space-y-3">
                  {job.notifications.map((n) => (
                    <li key={n.id} className="flex items-center justify-between gap-2 text-sm">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-foreground capitalize">{n.template.replace(/^job_/, "").replace(/_/g, " ")}</p>
                        <p className="text-muted-foreground">{formatDateTime(n.createdAt)}</p>
                      </div>
                      <ToneBadge tone={n.status === "SENT" ? "success" : "danger"} title={n.error ?? undefined}>
                        {n.status === "SENT" ? "Sent" : "Failed"}
                      </ToneBadge>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function Card({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-xl border bg-card p-5 shadow-card sm:p-6">
      <div className="mb-4">
        <h2 className="text-base font-semibold text-foreground">{title}</h2>
        {description && <p className="text-sm text-muted-foreground">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function Item({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={className}>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm break-words text-foreground">{children}</dd>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium text-foreground tabular-nums">{children}</dd>
    </div>
  );
}
