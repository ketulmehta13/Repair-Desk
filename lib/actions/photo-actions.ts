"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/authz";
import type { UploadTicket } from "@/lib/integrations/uploads";
import { attachPhoto, createPhotoUploadTicket } from "@/lib/services/photo.service";
import { toActionError } from "./result";
import type { ActionState } from "./state";

export async function requestPhotoUploadAction(
  jobId: string,
  type: "BEFORE" | "AFTER",
): Promise<{ ok: true; ticket: UploadTicket } | { ok: false; message: string }> {
  try {
    const user = await requireRole("ADMIN", "TECHNICIAN");
    return { ok: true, ticket: await createPhotoUploadTicket(jobId, type, user) };
  } catch (error) {
    const state = toActionError(error, { action: "requestPhotoUpload", jobId });
    return { ok: false, message: state.status === "error" ? state.message : "Upload not allowed." };
  }
}

export async function attachPhotoAction(jobId: string, type: "BEFORE" | "AFTER", url: string): Promise<ActionState> {
  try {
    const user = await requireRole("ADMIN", "TECHNICIAN");
    await attachPhoto(jobId, { type, url }, user);
    revalidatePath("/", "layout");
    return { status: "success", message: `${type === "AFTER" ? "After" : "Before"}-repair photo added.` };
  } catch (error) {
    return toActionError(error, { action: "attachPhoto", jobId });
  }
}
