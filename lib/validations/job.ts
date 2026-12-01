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
