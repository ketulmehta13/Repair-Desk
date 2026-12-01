import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { MockPayForm } from "@/components/tracking/mock-pay-form";
import { db } from "@/lib/db";
import { serverEnv } from "@/lib/env";
import { formatPaise } from "@/lib/format";
import { paymentGateway } from "@/lib/integrations/razorpay";

export const metadata: Metadata = { title: "Test checkout", robots: { index: false } };

/** Stand-in for Razorpay's hosted checkout, only when Razorpay keys aren't configured. */
export default async function MockCheckoutPage({ params }: PageProps<"/pay/mock/[linkId]">) {
  if (paymentGateway().name !== "mock") notFound();
  const { linkId } = await params;
  const payment = await db.payment.findUnique({
    where: { razorpayPaymentLinkId: linkId },
    select: { amountPaise: true, status: true, job: { select: { jobNumber: true, brand: true, model: true } } },
  });
  if (!payment) notFound();

  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4 py-10">
      <div className="w-full max-w-sm rounded-xl border bg-card p-6 shadow-card">
        <p className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-warning-soft px-2.5 py-1 text-xs font-medium text-warning">
          Test mode · no real money
        </p>
        <p className="text-sm text-muted-foreground">{serverEnv().SHOP_NAME}</p>
        <h1 className="mt-1 text-lg font-semibold text-foreground">
          {payment.job.jobNumber} · {payment.job.brand} {payment.job.model}
        </h1>
        <p className="mt-6 text-sm text-muted-foreground">Amount</p>
        <p className="text-3xl font-semibold tracking-tight text-foreground tabular-nums">{formatPaise(payment.amountPaise)}</p>
        {payment.status === "PAID" ? (
          <p className="mt-6 rounded-lg bg-success-soft px-3 py-2 text-sm font-medium text-success">This link has already been paid.</p>
        ) : (
          <MockPayForm linkId={linkId} amountLabel={formatPaise(payment.amountPaise)} />
        )}
        <p className="mt-6 flex items-center gap-1.5 text-xs text-muted-foreground">
          <ShieldCheck className="size-4" aria-hidden /> Simulates Razorpay with a signed webhook.
        </p>
      </div>
    </main>
  );
}
