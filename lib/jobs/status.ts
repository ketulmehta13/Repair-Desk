// Presentation metadata for job statuses (labels, badge tones, progress).
// Pure and client-safe: used by badges, progress bars, tabs, seed and job.service.
import { JobStatus } from "@/lib/generated/prisma/enums";

export { JobStatus };

export type StatusTone = "neutral" | "warning" | "info" | "ready" | "success" | "danger";

interface StatusMeta {
  label: string;
  tone: StatusTone;
  /** Lifecycle completion shown in progress bars. */
  progress: number;
}

export const JOB_STATUS_META: Record<JobStatus, StatusMeta> = {
  RECEIVED: { label: "Received", tone: "neutral", progress: 10 },
  DIAGNOSED: { label: "Diagnosed", tone: "neutral", progress: 25 },
  QUOTE_SENT: { label: "Quote sent", tone: "warning", progress: 40 },
  APPROVED: { label: "Approved", tone: "info", progress: 50 },
  IN_REPAIR: { label: "In repair", tone: "info", progress: 65 },
  READY: { label: "Ready", tone: "ready", progress: 85 },
  PAID: { label: "Paid", tone: "success", progress: 95 },
  DELIVERED: { label: "Delivered", tone: "success", progress: 100 },
  // Side paths. Closed jobs read as complete (100%) but render in the danger tone.
  REJECTED: { label: "Rejected", tone: "danger", progress: 45 },
  RETURNED: { label: "Returned", tone: "danger", progress: 100 },
  CANCELLED: { label: "Cancelled", tone: "danger", progress: 100 },
};

export const ALL_JOB_STATUSES = Object.keys(JOB_STATUS_META) as JobStatus[];

/** Statuses where the device is still in the shop and work is outstanding. */
export const OPEN_JOB_STATUSES: readonly JobStatus[] = [
  "RECEIVED",
  "DIAGNOSED",
  "QUOTE_SENT",
  "APPROVED",
  "IN_REPAIR",
  "READY",
  "PAID",
  "REJECTED",
];

export const CLOSED_JOB_STATUSES: readonly JobStatus[] = ["DELIVERED", "RETURNED", "CANCELLED"];

export function getJobProgress(status: JobStatus): number {
  return JOB_STATUS_META[status].progress;
}

export function statusLabel(status: JobStatus): string {
  return JOB_STATUS_META[status].label;
}

export function statusTone(status: JobStatus): StatusTone {
  return JOB_STATUS_META[status].tone;
}
