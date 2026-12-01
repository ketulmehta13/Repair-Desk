import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { JobForm } from "@/components/jobs/job-form";
import { PageHeader } from "@/components/layout/page-header";
import { updateJobAction } from "@/lib/actions/job-actions";
import { db } from "@/lib/db";
import { toShopDateInput } from "@/lib/format";
import { CLOSED_JOB_STATUSES } from "@/lib/jobs/status";

export const metadata: Metadata = { title: "Edit job" };

export default async function EditJobPage({ params }: PageProps<"/admin/jobs/[id]/edit">) {
  const { id } = await params;
  const job = await db.job.findUnique({ where: { id } });
  if (!job) notFound();
  if (CLOSED_JOB_STATUSES.includes(job.status)) redirect(`/admin/jobs/${id}`);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={`Edit ${job.jobNumber}`} description="Status, quote and payment change through the job's actions, not here." />
      <JobForm
        mode="edit"
        action={updateJobAction.bind(null, job.id)}
        defaults={{
          deviceType: job.deviceType,
          brand: job.brand,
          model: job.model,
          serialOrImei: job.serialOrImei,
          problemDescription: job.problemDescription,
          accessoriesReceived: job.accessoriesReceived,
          expectedReadyAt: job.expectedReadyAt ? toShopDateInput(job.expectedReadyAt) : null,
        }}
        cancelHref={`/admin/jobs/${job.id}`}
      />
    </div>
  );
}
