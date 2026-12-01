import { z } from "zod";
import { indianMobileSchema } from "./job";

const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const customerSchema = z.object({
  name: z.string().trim().min(2, "Name is required").max(100),
  phone: indianMobileSchema,
  email: z.preprocess(blankToUndefined, z.email("Enter a valid email").optional()),
});

// bcrypt only uses the first 72 bytes, so longer passwords would silently be truncated.
const password = z.string().min(8, "Use at least 8 characters").max(72, "Use 72 characters or fewer");

const technicianBase = z.object({
  name: z.string().trim().min(2, "Name is required").max(80),
  email: z.email("Enter a valid email").trim().toLowerCase(),
  avatarUrl: z.preprocess(blankToUndefined, z.url({ protocol: /^https$/, error: "Use an https:// image URL" }).optional()),
});

export const createTechnicianSchema = technicianBase.extend({ password });

/** On edit a blank password means "keep the current one". */
export const updateTechnicianSchema = technicianBase.extend({
  password: z.preprocess(blankToUndefined, password.optional()),
});

export type CustomerInput = z.infer<typeof customerSchema>;
export type CreateTechnicianInput = z.infer<typeof createTechnicianSchema>;
export type UpdateTechnicianInput = z.infer<typeof updateTechnicianSchema>;
