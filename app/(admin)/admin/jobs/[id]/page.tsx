import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JobDetailView } from "@/components/jobs/job-detail-view";
import { requireRolePage } from "@/lib/authz";
import { db } from "@/lib/db";
import { getJobDetail } from "@/lib/services/job-detail.service";
import { listActiveTechnicians } from "@/lib/services/technician.service";

export async function generateMetadata({ params }: PageProps<"/admin/jobs/[id]">): Promise<Metadata> {
  const { id } = await params;
  const job = await db.job.findUnique({ where: { id }, select: { jobNumber: true } });
  return { title: job?.jobNumber ?? "Job not found" };
}

export default async function AdminJobPage({ params, searchParams }: PageProps<"/admin/jobs/[id]">) {
  const admin = await requireRolePage("ADMIN");
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const [job, technicians] = await Promise.all([getJobDetail(id, { type: "ADMIN", userId: admin.id }), listActiveTechnicians()]);
  if (!job) notFound();

  const banner = sp.created
    ? `Job ${job.jobNumber} created. The customer is being sent the tracking link on WhatsApp.`
    : sp.updated
      ? "Job details saved."
      : undefined;

  return <JobDetailView job={job} viewer="ADMIN" technicians={technicians} backHref="/admin/jobs" backLabel="Jobs" banner={banner} />;
}
