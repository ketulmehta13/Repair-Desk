// Staff session policy, shared by the server (Auth.js) and the browser idle timer.
// Client-safe: no server imports.

/** Signed out after this long with no activity (server-enforced, sliding). */
export const IDLE_TIMEOUT_SECONDS = 30 * 60;

/** Hard cap from sign-in, however active the user is (one working day). */
export const MAX_SESSION_SECONDS = 12 * 60 * 60;

/** The browser warns this long before the idle sign-out. */
export const IDLE_WARNING_SECONDS = 2 * 60;

/** While active, the browser refreshes the server session at most this often. */
export const KEEPALIVE_INTERVAL_SECONDS = 5 * 60;

/** True once a session started at `loginAt` (epoch seconds) has passed the hard cap. */
export function isPastMaxSession(loginAt: number | undefined, nowSeconds: number): boolean {
  return typeof loginAt === "number" && nowSeconds - loginAt >= MAX_SESSION_SECONDS;
}

/** Why the login page is being shown (?reason=…), for a friendly message. */
export type SignOutReason = "idle" | "expired";
