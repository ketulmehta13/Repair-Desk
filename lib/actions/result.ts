import "server-only";
import { unstable_rethrow } from "next/navigation";
import { isAppError } from "@/lib/errors";
import { logger } from "@/lib/logger";
import type { ActionState } from "./state";

// Server-side helpers for building ActionState. Client code imports ./state instead;
// importing this file from a client component would pull the server logger into the bundle.
export type { ActionState } from "./state";

/** Converts a thrown error into an ActionState. Redirects/notFound are re-thrown so Next can handle them. */
export function toActionError(error: unknown, context: Record<string, unknown> = {}): ActionState {
  unstable_rethrow(error);
  if (isAppError(error)) {
    const fieldErrors = error.details?.fieldErrors as Record<string, string[] | undefined> | undefined;
    return { status: "error", message: error.message, ...(fieldErrors && { fieldErrors }) };
  }
  logger.error("action.unexpected_error", { ...context, error });
  return { status: "error", message: "Something went wrong. Please try again." };
}

const NEVER_ECHO = new Set(["password", "currentPassword"]);

/** Attaches the submitted form values (minus secrets) to an error state. */
export function withValues(state: ActionState, formData: FormData): ActionState {
  if (state.status !== "error") return state;
  const values: Record<string, string> = {};
  for (const [key, value] of formData.entries()) {
    if (typeof value === "string" && !key.startsWith("$ACTION") && !NEVER_ECHO.has(key)) values[key] = value;
  }
  return { ...state, values };
}
