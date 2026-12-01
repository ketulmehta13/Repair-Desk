"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/authz";
import { AppError } from "@/lib/errors";
import { rupeesToPaise } from "@/lib/format";
import type { JobStatus } from "@/lib/generated/prisma/enums";
import { findCustomerByPhone } from "@/lib/services/customer.service";
import { assignTechnician, bulkAssignTechnician, createJob, updateJobDetails } from "@/lib/services/job-admin.service";
import { actorFromUser, transitionJob, type TransitionInput } from "@/lib/services/job.service";
import { indianMobileSchema, jobStatusSchema } from "@/lib/validations/job";
import { formDataToObject } from "@/lib/validations/parse";
import { toActionError, withValues, type ActionState } from "./result";

// Every action re-checks the role server-side; the UI hiding a button is never the guard.

function refreshScreens() {
  // All admin/tech screens are dynamic; revalidating the root layout refreshes whichever is open.
  revalidatePath("/", "layout");
}

export async function createJobAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  let jobId: string;
  try {
    const admin = await requireRole("ADMIN");
    const job = await createJob(formDataToObject(formData), admin);
    jobId = job.id;
  } catch (error) {
    return withValues(toActionError(error, { action: "createJob" }), formData);
  }
  refreshScreens();
  redirect(`/admin/jobs/${jobId}?created=1`);
}

export async function updateJobAction(jobId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireRole("ADMIN");
    await updateJobDetails(jobId, formDataToObject(formData), admin);
  } catch (error) {
    return withValues(toActionError(error, { action: "updateJob", jobId }), formData);
  }
  refreshScreens();
  redirect(`/admin/jobs/${jobId}?updated=1`);
}

/** Converts an optional rupee field to paise, recording a field error if it's malformed. */
function moneyField(raw: FormDataEntryValue | null, field: string, errors: Record<string, string[]>): number | undefined {
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) return undefined;
  const paise = rupeesToPaise(text);
  if (paise === null) errors[field] = ["Enter an amount like 1499 or 1499.50"];
  return paise ?? undefined;
}

/**
 * Generic status change used by the job detail action buttons (admin and technician).
 * Rupee inputs are converted to integer paise here; everything else is validated in transitionJob.
 */
export async function transitionJobAction(
  jobId: string,
  toStatus: JobStatus,
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  try {
    const user = await requireRole("ADMIN", "TECHNICIAN");
    const to = jobStatusSchema.parse(toStatus);

    const fieldErrors: Record<string, string[]> = {};
    const input: TransitionInput = {
      note: (formData.get("note") as string | null) ?? undefined,
      diagnosisNotes: (formData.get("diagnosisNotes") as string | null) ?? undefined,
      quoteAmountPaise: moneyField(formData.get("quoteAmount"), "quoteAmount", fieldErrors),
      diagnosisFeePaise: moneyField(formData.get("diagnosisFee"), "diagnosisFee", fieldErrors),
    };
    if (Object.keys(fieldErrors).length) {
      throw new AppError("VALIDATION", "Please check the highlighted fields.", { fieldErrors });
    }
    // Drop empty optional strings so the strict schema sees only provided values.
    for (const key of ["note", "diagnosisNotes"] as const) if (!input[key]?.trim()) delete input[key];

    const result = await transitionJob(jobId, to, actorFromUser(user), input);
    refreshScreens();
    return { status: "success", message: `${result.jobNumber} moved to ${to.replace("_", " ").toLowerCase()}.` };
  } catch (error) {
    if (error instanceof AppError && error.details?.fieldErrors) {
      // Map service field names back to the form's rupee field names.
      const fe = error.details.fieldErrors as Record<string, string[]>;
      if (fe.quoteAmountPaise) fe.quoteAmount = fe.quoteAmountPaise;
      if (fe.diagnosisFeePaise) fe.diagnosisFee = fe.diagnosisFeePaise;
    }
    return toActionError(error, { action: "transitionJob", jobId, toStatus });
  }
}

export async function assignTechnicianAction(jobId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireRole("ADMIN");
    const raw = formData.get("technicianId");
    const technicianId = typeof raw === "string" && raw && raw !== "unassigned" ? raw : null;
    const job = await assignTechnician(jobId, technicianId, admin);
    refreshScreens();
    return { status: "success", message: technicianId ? `${job.jobNumber} assigned.` : `${job.jobNumber} unassigned.` };
  } catch (error) {
    return toActionError(error, { action: "assignTechnician", jobId });
  }
}

export async function bulkAssignAction(jobIds: string[], technicianId: string): Promise<ActionState> {
  try {
    const admin = await requireRole("ADMIN");
    const { updated, skipped } = await bulkAssignTechnician({ jobIds, technicianId }, admin);
    refreshScreens();
    const skippedNote = skipped ? ` ${skipped} closed job${skipped === 1 ? " was" : "s were"} skipped.` : "";
    return { status: "success", message: `${updated} job${updated === 1 ? "" : "s"} assigned.${skippedNote}` };
  } catch (error) {
    return toActionError(error, { action: "bulkAssign" });
  }
}

/** New Job form: look up an existing customer by phone to prefill name/email. */
export async function lookupCustomerAction(phone: string) {
  await requireRole("ADMIN");
  const parsed = indianMobileSchema.safeParse(phone);
  if (!parsed.success) return null;
  const customer = await findCustomerByPhone(parsed.data);
  return customer ? { name: customer.name, email: customer.email, jobCount: customer._count.jobs } : null;
}
