import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PrintButton } from "@/components/jobs/print-button";
import { formatDate, formatDateTime, formatPaise } from "@/lib/format";
import { getTrackingView } from "@/lib/services/tracking.service";

export const metadata: Metadata = { title: "Invoice", robots: { index: false, follow: false } };

export default async function InvoicePage({ params }: PageProps<"/track/[token]/invoice">) {
  const { token } = await params;
  const view = await getTrackingView(token);
  if (!view || view.paidPaise === 0) notFound();

  return (
    <main className="min-h-dvh bg-background px-4 py-6 sm:py-10">
      <div className="mx-auto w-full max-w-lg space-y-4">
        <div className="no-print flex items-center justify-between">
          <Link href={`/track/${view.token}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
            <ArrowLeft className="size-4" aria-hidden /> Back
          </Link>
          <PrintButton label="Print / save PDF" />
        </div>

        <article className="rounded-xl border bg-card p-6 shadow-card print:border-0 print:shadow-none">
          <header className="flex items-start justify-between gap-4 border-b pb-5">
            <div>
              <p className="font-semibold text-foreground">{view.shopName}</p>
              <p className="text-sm text-muted-foreground">Repair invoice</p>
            </div>
            <div className="text-right text-sm">
              <p className="font-medium text-foreground">{view.jobNumber}</p>
              <p className="text-muted-foreground">{formatDate(view.payments.at(-1)?.paidAt ?? new Date())}</p>
            </div>
          </header>

          <dl className="grid grid-cols-2 gap-3 py-5 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Billed to</dt>
              <dd className="font-medium text-foreground">{view.customerFirstName}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Device</dt>
              <dd className="font-medium text-foreground">{view.device}</dd>
            </div>
          </dl>

          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-xs text-muted-foreground">
                <th className="py-2 font-medium">Description</th>
                <th className="py-2 text-right font-medium">Amount</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b">
                <td className="py-3 text-foreground">
                  {view.status === "RETURNED" ? "Diagnosis fee" : "Repair service"}
                  {view.diagnosis && <p className="mt-0.5 text-xs text-muted-foreground">{view.diagnosis}</p>}
                </td>
                <td className="py-3 text-right text-foreground tabular-nums">{formatPaise(view.paidPaise)}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr>
                <td className="pt-3 font-semibold text-foreground">Total paid</td>
                <td className="pt-3 text-right font-semibold text-foreground tabular-nums">{formatPaise(view.paidPaise)}</td>
              </tr>
            </tfoot>
          </table>

          <div className="mt-6 space-y-1 border-t pt-4 text-xs text-muted-foreground">
            {view.payments.map((p) => (
              <p key={p.id}>
                {p.method === "CASH" ? "Paid in cash" : "Paid online"}
                {p.paidAt && ` · ${formatDateTime(p.paidAt)}`}
                {p.reference && ` · Ref ${p.reference}`}
              </p>
            ))}
            <p>Thank you for choosing {view.shopName}.</p>
          </div>
        </article>
      </div>
    </main>
  );
}
