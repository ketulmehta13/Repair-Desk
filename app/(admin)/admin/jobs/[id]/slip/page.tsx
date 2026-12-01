import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { ArrowLeft } from "lucide-react";
import { DEVICE_LABELS } from "@/components/jobs/device-icon";
import { PrintButton } from "@/components/jobs/print-button";
import { requireRolePage } from "@/lib/authz";
import { serverEnv } from "@/lib/env";
import { formatDate, formatDateTime, formatPhone } from "@/lib/format";
import { getJobDetail } from "@/lib/services/job-detail.service";

export const metadata: Metadata = { title: "Job slip" };

/** Printable job slip handed to the customer at drop-off; the QR opens their tracking page. */
export default async function JobSlipPage({ params }: PageProps<"/admin/jobs/[id]/slip">) {
  const admin = await requireRolePage("ADMIN");
  const { id } = await params;
  const job = await getJobDetail(id, { type: "ADMIN", userId: admin.id });
  if (!job) notFound();

  // Generated server-side from our own URL, so injecting the SVG is safe.
  const qrSvg = await QRCode.toString(job.trackingUrl, { type: "svg", margin: 0, errorCorrectionLevel: "M" });
  const shopName = serverEnv().SHOP_NAME;

  return (
    <div className="space-y-6">
      <div className="no-print flex items-center justify-between gap-3">
        <Link href={`/admin/jobs/${job.id}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden /> {job.jobNumber}
        </Link>
        <PrintButton />
      </div>

      <article className="mx-auto max-w-2xl rounded-xl border bg-card p-8 shadow-card print:max-w-none print:border-0 print:p-0 print:shadow-none">
        <header className="flex items-start justify-between gap-6 border-b pb-6">
          <div>
            <p className="text-sm font-medium text-muted-foreground">{shopName}</p>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight text-foreground">{job.jobNumber}</h1>
            <p className="mt-1 text-sm text-muted-foreground">Received {formatDateTime(job.createdAt)}</p>
          </div>
          <div className="text-center">
            <div className="size-28 [&_svg]:size-full" aria-label="QR code linking to the repair tracking page" role="img" dangerouslySetInnerHTML={{ __html: qrSvg }} />
            <p className="mt-2 text-xs text-muted-foreground">Scan to track</p>
          </div>
        </header>

        <dl className="grid grid-cols-2 gap-x-8 gap-y-4 py-6 text-sm">
          <SlipItem label="Customer">{job.customer.name}</SlipItem>
          <SlipItem label="Phone">{formatPhone(job.customer.phone)}</SlipItem>
          <SlipItem label="Device">
            {job.brand} {job.model} ({DEVICE_LABELS[job.deviceType]})
          </SlipItem>
          <SlipItem label="Serial / IMEI">{job.serialOrImei ?? "—"}</SlipItem>
          <SlipItem label="Problem reported" wide>
            {job.problemDescription}
          </SlipItem>
          <SlipItem label="Accessories received">{job.accessoriesReceived ?? "None"}</SlipItem>
          <SlipItem label="Expected ready by">{job.expectedReadyAt ? formatDate(job.expectedReadyAt) : "We'll update you"}</SlipItem>
        </dl>

        <p className="border-t pt-4 text-xs break-all text-muted-foreground">Track online: {job.trackingUrl}</p>
        <p className="mt-2 text-xs text-muted-foreground">
          Please bring this slip when collecting your device. Devices not collected within 30 days of being ready may incur a storage fee.
        </p>

        <div className="mt-12 grid grid-cols-2 gap-8 text-xs text-muted-foreground">
          <p className="border-t pt-2">Customer signature</p>
          <p className="border-t pt-2">Received by</p>
        </div>
      </article>
    </div>
  );
}

function SlipItem({ label, children, wide }: { label: string; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={wide ? "col-span-2" : undefined}>
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 break-words text-foreground">{children}</dd>
    </div>
  );
}
