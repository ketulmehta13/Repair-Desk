// WhatsApp message copy per job status. Pure, so wording is unit tested.
import type { JobStatus } from "@/lib/generated/prisma/enums";
import { formatPaise } from "@/lib/format";

export interface TemplateContext {
  shopName: string;
  customerName: string;
  jobNumber: string;
  device: string;
  trackingUrl: string;
  amountPaise: number | null;
}

export type NotificationTemplate =
  | "job_received"
  | "job_quote_sent"
  | "job_ready"
  | "job_paid"
  | "job_delivered"
  | "quote_reminder"
  | "pickup_reminder";

/** Reminder copy sent by the daily crons (not tied to a status change). */
export function renderReminder(kind: "quote_reminder" | "pickup_reminder", c: TemplateContext): string {
  const amount = c.amountPaise !== null ? formatPaise(c.amountPaise) : null;
  return kind === "quote_reminder"
    ? `Hi ${firstName(c.customerName)}, a reminder from ${c.shopName}: your repair quote for ${c.device} (job ${c.jobNumber})` +
        `${amount ? ` is ${amount}` : ""} is waiting for your approval. Approve or decline here: ${c.trackingUrl}`
    : `Hi ${firstName(c.customerName)}, your ${c.device} (job ${c.jobNumber}) is repaired and waiting for you at ${c.shopName}. ` +
        `Please collect it soon.${amount ? ` Amount due: ${amount}.` : ""} Details: ${c.trackingUrl}`;
}

const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

const TEMPLATES: Partial<Record<JobStatus, { id: NotificationTemplate; render: (c: TemplateContext) => string }>> = {
  RECEIVED: {
    id: "job_received",
    render: (c) =>
      `Hi ${firstName(c.customerName)}, ${c.shopName} has received your ${c.device} (job ${c.jobNumber}). ` +
      `Track the repair here: ${c.trackingUrl}`,
  },
  QUOTE_SENT: {
    id: "job_quote_sent",
    render: (c) =>
      `Hi ${firstName(c.customerName)}, the repair quote for your ${c.device} (job ${c.jobNumber}) is ` +
      `${c.amountPaise !== null ? formatPaise(c.amountPaise) : "ready"}. Approve or reject it here: ${c.trackingUrl}`,
  },
  READY: {
    id: "job_ready",
    render: (c) =>
      `Good news ${firstName(c.customerName)}! Your ${c.device} (job ${c.jobNumber}) is repaired and ready for pickup. ` +
      `${c.amountPaise !== null ? `Amount due: ${formatPaise(c.amountPaise)}. ` : ""}Pay online: ${c.trackingUrl}`,
  },
  PAID: {
    id: "job_paid",
    render: (c) =>
      `Thanks ${firstName(c.customerName)}, we've received ${c.amountPaise !== null ? formatPaise(c.amountPaise) : "your payment"} ` +
      `for job ${c.jobNumber}. Your invoice: ${c.trackingUrl}`,
  },
  DELIVERED: {
    id: "job_delivered",
    render: (c) => `Your ${c.device} (job ${c.jobNumber}) has been handed over. Thank you for choosing ${c.shopName}!`,
  },
};

/** Returns null for statuses that don't notify the customer. */
export function renderJobStatusMessage(
  status: JobStatus,
  context: TemplateContext,
): { template: NotificationTemplate; body: string } | null {
  const t = TEMPLATES[status];
  return t ? { template: t.id, body: t.render(context) } : null;
}

export function trackingUrl(appUrl: string, token: string): string {
  return `${appUrl.replace(/\/+$/, "")}/track/${encodeURIComponent(token)}`;
}
