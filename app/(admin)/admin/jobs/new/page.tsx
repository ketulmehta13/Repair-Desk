import type { Metadata } from "next";
import { JobForm } from "@/components/jobs/job-form";
import { PageHeader } from "@/components/layout/page-header";
import { createJobAction } from "@/lib/actions/job-actions";
import { toShopDateInput } from "@/lib/format";
import { listActiveTechnicians } from "@/lib/services/technician.service";
import { addDays } from "@/lib/time";

export const metadata: Metadata = { title: "New job" };

export default async function NewJobPage() {
  const technicians = await listActiveTechnicians();

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="New job" description="Create a job card when a customer drops off a device." />
      <JobForm
        mode="create"
        action={createJobAction}
        technicians={technicians}
        // Default promise date: three days out, in shop time.
        defaults={{ expectedReadyAt: toShopDateInput(addDays(new Date(), 3)) }}
        cancelHref="/admin/jobs"
      />
    </div>
  );
}
