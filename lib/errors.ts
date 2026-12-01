// One error shape for the whole app, so server actions and route handlers can
// return a consistent `{ error: { code, message } }` payload.

export const ERROR_STATUS = {
  VALIDATION: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  INVALID_TRANSITION: 409,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  INTERNAL: 500,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

export class AppError extends Error {
  readonly status: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "AppError";
    this.status = ERROR_STATUS[code];
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

export interface ErrorPayload {
  error: { code: ErrorCode; message: string; details?: Record<string, unknown> };
}

/** Converts any thrown value into the public error payload (never leaks internals). */
export function toErrorPayload(error: unknown): ErrorPayload {
  if (isAppError(error)) {
    return { error: { code: error.code, message: error.message, details: error.details } };
  }
  return { error: { code: "INTERNAL", message: "Something went wrong. Please try again." } };
}
