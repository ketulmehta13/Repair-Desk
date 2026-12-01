import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CheckCircle2, FileText, Wrench } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ToneBadge } from "@/components/common/tone-badge";
import { DEVICE_LABELS } from "@/components/jobs/device-icon";
import { StatusBadge } from "@/components/jobs/status-badge";
import { CustomerActions } from "@/components/tracking/customer-actions";
import { StepProgress } from "@/components/tracking/step-progress";
import { formatDate, formatDateTime, formatPaise } from "@/lib/format";
import type { JobStatus } from "@/lib/jobs/status";
import { getTrackingView } from "@/lib/services/tracking.service";

// Private per-customer page: keep it out of search engines.
export const metadata: Metadata = { title: "Track your repair", robots: { index: false, follow: false } };

const EVENT_TEXT: Record<JobStatus, string> = {
  RECEIVED: "We received your device",
  DIAGNOSED: "Diagnosis complete",
  QUOTE_SENT: "Quote sent to you",
  APPROVED: "You approved the quote",
  REJECTED: "You declined the quote",
  IN_REPAIR: "Repair in progress",
  READY: "Ready for pickup",
  PAID: "Payment received",
  DELIVERED: "Collected. Thank you!",
  RETURNED: "Device returned to you",
  CANCELLED: "Job cancelled",
};

export default async function TrackPage({ params, searchParams }: PageProps<"/track/[token]">) {
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const view = await getTrackingView(token);
  if (!view) notFound();

  const justPaid = sp.paid === "1";
  const hasInvoice = view.paidPaise > 0;

  return (
    <main className="min-h-dvh bg-background px-4 py-6 sm:py-10">
      <div className="mx-auto w-full max-w-lg space-y-4">
        <header className="flex items-center gap-2.5 px-1">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <Wrench className="size-4" aria-hidden />
          </span>
          <span className="font-semibold text-foreground">{view.shopName}</span>
        </header>

        {justPaid && view.status === "READY" && (
          <div role="status" className="rounded-xl bg-info-soft px-4 py-3 text-sm text-info">
            We&apos;re confirming your payment with the bank. Refresh this page in a moment.
          </div>
        )}
        {justPaid && view.status !== "READY" && view.paidPaise > 0 && (
          <div role="status" className="flex items-center gap-2 rounded-xl bg-success-soft px-4 py-3 text-sm font-medium text-success">
            <CheckCircle2 className="size-4" aria-hidden /> Payment received. Thank you!
          </div>
        )}

        <section className="rounded-xl border bg-card p-5 shadow-card">
          <p className="text-sm text-muted-foreground">Hi {view.customerFirstName}, here&apos;s your repair</p>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">{view.jobNumber}</h1>
            <StatusBadge status={view.status} />
          </div>
          <p className="mt-1 text-sm text-secondary-foreground">
            {view.device} · {DEVICE_LABELS[view.deviceType]}
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Received</dt>
              <dd className="font-medium text-foreground">{formatDate(view.receivedAt)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Expected ready</dt>
              <dd className="font-medium text-foreground">{view.expectedReadyAt ? formatDate(view.expectedReadyAt) : "We'll update you"}</dd>
            </div>
          </dl>
          <div className="mt-6">
            <StepProgress status={view.status} />
          </div>
        </section>

        {(view.status === "QUOTE_SENT" || view.status === "READY") && (
          <section className="rounded-xl border-2 border-primary/30 bg-card p-5 shadow-card">
            <h2 className="text-base font-semibold text-foreground">{view.status === "QUOTE_SENT" ? "Your quote" : "Ready for pickup"}</h2>
            {view.diagnosis && view.status === "QUOTE_SENT" && <p className="mt-2 text-sm text-secondary-foreground">{view.diagnosis}</p>}
            <p className="mt-4 text-xs text-muted-foreground">{view.status === "QUOTE_SENT" ? "Repair cost" : "Amount due"}</p>
            <p className="mb-5 text-3xl font-semibold tracking-tight text-foreground tabular-nums">
              {view.payablePaise !== null ? formatPaise(view.payablePaise) : "—"}
            </p>
            <CustomerActions
              token={view.token}
              status={view.status}
              verified={view.verified}
              maskedPhone={view.maskedPhone}
              amountPaise={view.payablePaise}
            />
            {view.status === "READY" && <p className="mt-3 text-center text-xs text-muted-foreground">You can also pay in cash at the shop.</p>}
          </section>
        )}

        {view.diagnosis && view.status !== "QUOTE_SENT" && (
          <section className="rounded-xl border bg-card p-5 shadow-card">
            <h2 className="text-base font-semibold text-foreground">Diagnosis</h2>
            <p className="mt-2 text-sm text-secondary-foreground">{view.diagnosis}</p>
            {view.quoteAmountPaise !== null && (
              <p className="mt-3 text-sm text-muted-foreground">
                Quoted: <span className="font-medium text-foreground">{formatPaise(view.quoteAmountPaise)}</span>
              </p>
            )}
          </section>
        )}

        {hasInvoice && (
          <section className="flex items-center justify-between gap-3 rounded-xl border bg-card p-5 shadow-card">
            <div>
              <h2 className="text-base font-semibold text-foreground">Paid {formatPaise(view.paidPaise)}</h2>
              <p className="text-sm text-muted-foreground">Your invoice is ready.</p>
            </div>
            <Button variant="outline" asChild>
              <Link href={`/track/${view.token}/invoice`}>
                <FileText aria-hidden /> Invoice
              </Link>
            </Button>
          </section>
        )}

        {view.photos.length > 0 && (
          <section className="rounded-xl border bg-card p-5 shadow-card">
            <h2 className="mb-3 text-base font-semibold text-foreground">Photos</h2>
            <ul className="grid grid-cols-2 gap-3">
              {view.photos.map((p) => (
                <li key={p.id} className="space-y-1.5">
                  <a href={p.url} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-lg border bg-muted">
                    {/* eslint-disable-next-line @next/next/no-img-element -- remote user uploads; sizes unknown */}
                    <img src={p.url} alt={`${p.type === "AFTER" ? "After" : "Before"} repair`} loading="lazy" className="aspect-[4/3] w-full object-cover" />
                  </a>
                  <ToneBadge tone={p.type === "AFTER" ? "success" : "neutral"}>{p.type === "AFTER" ? "After repair" : "When received"}</ToneBadge>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="rounded-xl border bg-card p-5 shadow-card">
          <h2 className="mb-4 text-base font-semibold text-foreground">Updates</h2>
          <ol className="space-y-4">
            {[...view.timeline].reverse().map((e, i) => (
              <li key={e.id} className="flex gap-3">
                <span aria-hidden className={i === 0 ? "mt-1.5 size-2.5 shrink-0 rounded-full bg-primary" : "mt-1.5 size-2.5 shrink-0 rounded-full bg-border"} />
                <div>
                  <p className={i === 0 ? "text-sm font-medium text-foreground" : "text-sm text-secondary-foreground"}>{EVENT_TEXT[e.status]}</p>
                  <time className="text-xs text-muted-foreground" dateTime={new Date(e.at).toISOString()}>
                    {formatDateTime(e.at)}
                  </time>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <p className="px-1 text-center text-xs text-muted-foreground">Keep this link private: anyone with it can see your repair status.</p>
      </div>
    </main>
  );
}
