import { z } from "zod";
import { JobStatus } from "@/lib/generated/prisma/enums";
import { MAX_AMOUNT_PAISE } from "@/lib/jobs/transitions";

const paise = z
  .number({ error: "Amount must be a number" })
  .int("Amount must be whole paise")
  .min(0, "Amount can't be negative")
  .max(MAX_AMOUNT_PAISE, "Amount is too large");

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be ${max} characters or fewer`)
    .optional()
    .transform((v) => (v ? v : undefined));

export const jobStatusSchema = z.enum(JobStatus);

/** Shape of the optional data that can accompany a status change. Unknown keys are rejected. */
export const transitionInputSchema = z.strictObject({
  note: optionalText(500),
  diagnosisNotes: optionalText(2000),
  quoteAmountPaise: paise.optional(),
  diagnosisFeePaise: paise.optional(),
  payment: z
    .strictObject({
      razorpayPaymentId: z.string().trim().min(1).max(100),
      razorpayPaymentLinkId: z.string().trim().min(1).max(100).optional(),
    })
    .optional(),
});

export type TransitionInputData = z.infer<typeof transitionInputSchema>;

// ─── Job create / edit (admin forms) ────────────────────────────────────────

/** Form inputs arrive as strings; "" means "not provided". */
const blankToUndefined = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);

export const indianMobileSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s-]/g, "").replace(/^(\+91|91|0)(?=\d{10}$)/, ""))
  .pipe(z.string().regex(/^[6-9]\d{9}$/, "Enter a valid 10-digit mobile number"));

/** "2026-12-05" → end of that day in India (a job "due on the 5th" isn't overdue until the 5th is over). */
const shopDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Pick a valid date")
  .transform((d) => new Date(`${d}T23:59:59+05:30`))
  .refine((d) => !Number.isNaN(d.getTime()), "Pick a valid date");

export const jobDetailsSchema = z.object({
  deviceType: z.enum(["PHONE", "LAPTOP", "TABLET", "APPLIANCE", "OTHER"], { error: "Choose a device type" }),
  brand: z.string().trim().min(1, "Brand is required").max(60),
  model: z.string().trim().min(1, "Model is required").max(80),
  serialOrImei: z.preprocess(blankToUndefined, z.string().trim().max(40).optional()),
  problemDescription: z.string().trim().min(5, "Describe the problem (at least 5 characters)").max(1000),
  accessoriesReceived: z.preprocess(blankToUndefined, z.string().trim().max(300).optional()),
  expectedReadyAt: z.preprocess(blankToUndefined, shopDateSchema.optional()),
});

export const createJobSchema = jobDetailsSchema.extend({
  customerPhone: indianMobileSchema,
  customerName: z.string().trim().min(2, "Customer name is required").max(100),
  customerEmail: z.preprocess(blankToUndefined, z.email("Enter a valid email").optional()),
  technicianId: z.preprocess(blankToUndefined, z.string().max(40).optional()),
});

export type JobDetailsInput = z.infer<typeof jobDetailsSchema>;
export type CreateJobInput = z.infer<typeof createJobSchema>;
