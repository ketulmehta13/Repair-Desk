// Pure route-access rules shared by proxy.ts (request gate) and server code.
// No framework imports, so it is unit-testable and safe to bundle anywhere.

export const ROLES = ["ADMIN", "TECHNICIAN"] as const;
export type AppRole = (typeof ROLES)[number];

export function isAppRole(value: unknown): value is AppRole {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function homePathFor(role: AppRole): string {
  return role === "ADMIN" ? "/admin" : "/tech";
}

/** Which role a protected path belongs to, or null for public paths. */
export function requiredRoleForPath(pathname: string): AppRole | null {
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return "ADMIN";
  if (pathname === "/tech" || pathname.startsWith("/tech/")) return "TECHNICIAN";
  return null;
}

export type AccessDecision =
  | { type: "allow" }
  | { type: "login" } // not signed in → send to /login
  | { type: "redirect"; to: string }; // signed in but wrong area → send to own home

export function decideAccess(role: AppRole | null, pathname: string): AccessDecision {
  const required = requiredRoleForPath(pathname);

  if (pathname === "/login") {
    return role ? { type: "redirect", to: homePathFor(role) } : { type: "allow" };
  }
  if (!required) return { type: "allow" };
  if (!role) return { type: "login" };
  // Admins and technicians each have their own area. An admin has no "my jobs" board,
  // and a technician must never see admin pages, so both are bounced to their home.
  if (role !== required) return { type: "redirect", to: homePathFor(role) };
  return { type: "allow" };
}

/** Only allow same-origin relative callback paths (prevents open redirects). */
export function safeCallbackPath(value: string | null | undefined): string | null {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  return value;
}
