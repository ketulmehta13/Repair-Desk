import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { JobDetailView } from "@/components/jobs/job-detail-view";
import { getCurrentUser, requireRolePage } from "@/lib/authz";
import { db } from "@/lib/db";
import { getJobDetail } from "@/lib/services/job-detail.service";

export async function generateMetadata({ params }: PageProps<"/tech/jobs/[id]">): Promise<Metadata> {
  const { id } = await params;
  const user = await getCurrentUser();
  // Scoped to the viewer, so even the tab title can't reveal another technician's job.
  const job = user ? await db.job.findFirst({ where: { id, technicianId: user.id }, select: { jobNumber: true } }) : null;
  return { title: job?.jobNumber ?? "Job not found" };
}

export default async function TechJobPage({ params }: PageProps<"/tech/jobs/[id]">) {
  const tech = await requireRolePage("TECHNICIAN");
  const { id } = await params;
  // getJobDetail returns null for jobs not assigned to this technician, so changing
  // the id in the URL yields the same 404 as a job that doesn't exist.
  const job = await getJobDetail(id, { type: "TECHNICIAN", userId: tech.id });
  if (!job) notFound();

  return <JobDetailView job={job} viewer="TECHNICIAN" backHref="/tech" backLabel="My jobs" />;
}
