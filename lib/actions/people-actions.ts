"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/authz";
import { updateCustomer } from "@/lib/services/customer.service";
import { createTechnician, setTechnicianActive, updateTechnician } from "@/lib/services/technician.service";
import { formDataToObject } from "@/lib/validations/parse";
import { toActionError, withValues, type ActionState } from "./result";

export async function updateCustomerAction(customerId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireRole("ADMIN");
    await updateCustomer(customerId, formDataToObject(formData), admin);
    revalidatePath("/admin", "layout");
    return { status: "success", message: "Customer updated." };
  } catch (error) {
    return withValues(toActionError(error, { action: "updateCustomer", customerId }), formData);
  }
}

export async function createTechnicianAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireRole("ADMIN");
    const tech = await createTechnician(formDataToObject(formData), admin);
    revalidatePath("/admin", "layout");
    return { status: "success", message: `${tech.name} can now sign in.` };
  } catch (error) {
    return withValues(toActionError(error, { action: "createTechnician" }), formData);
  }
}

export async function updateTechnicianAction(technicianId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const admin = await requireRole("ADMIN");
    await updateTechnician(technicianId, formDataToObject(formData), admin);
    revalidatePath("/admin", "layout");
    return { status: "success", message: "Technician updated." };
  } catch (error) {
    return withValues(toActionError(error, { action: "updateTechnician", technicianId }), formData);
  }
}

export async function setTechnicianActiveAction(technicianId: string, isActive: boolean): Promise<ActionState> {
  try {
    const admin = await requireRole("ADMIN");
    const { openJobs } = await setTechnicianActive(technicianId, isActive, admin);
    revalidatePath("/admin", "layout");
    if (isActive) return { status: "success", message: "Technician reactivated." };
    return {
      status: "success",
      message: openJobs
        ? `Deactivated. ${openJobs} open job${openJobs === 1 ? " is" : "s are"} still assigned. Reassign them from the Jobs page.`
        : "Technician deactivated.",
    };
  } catch (error) {
    return toActionError(error, { action: "setTechnicianActive", technicianId });
  }
}
