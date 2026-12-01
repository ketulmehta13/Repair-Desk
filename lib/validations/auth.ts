import { z } from "zod";

export const loginSchema = z.object({
  email: z.email("Enter a valid email address").trim().toLowerCase(),
  password: z.string().min(1, "Password is required").max(200),
  callbackUrl: z.string().optional(),
});

export type LoginInput = z.infer<typeof loginSchema>;
