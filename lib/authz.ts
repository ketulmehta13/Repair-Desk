import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { db } from "@/lib/db";
import { homePathFor, type AppRole } from "@/lib/access";
import { AppError } from "@/lib/errors";

export interface CurrentUser {
  id: string;
  name: string;
  email: string;
  role: AppRole;
  avatarUrl: string | null;
}

/** Thrown by server actions / route handlers when the actor lacks permission. */
export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to do this.") {
    super("FORBIDDEN", message);
    this.name = "ForbiddenError";
  }
}

export class UnauthenticatedError extends AppError {
  constructor(message = "Please sign in to continue.") {
    super("UNAUTHENTICATED", message);
    this.name = "UnauthenticatedError";
  }
}

/**
 * Resolves the signed-in user from the JWT *and* re-checks the database, so a
 * technician deactivated mid-shift loses access on their next request rather
 * than when their JWT expires. Memoised per request with React `cache`.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;

  const user = await db.user.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, role: true, avatarUrl: true, isActive: true },
  });
  if (!user || !user.isActive) return null;

  return { id: user.id, name: user.name, email: user.email, role: user.role, avatarUrl: user.avatarUrl };
});

/** For pages and layouts: redirects instead of throwing. */
export async function requireRolePage(role: AppRole): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.role !== role) redirect(homePathFor(user.role));
  return user;
}

/** For server actions and route handlers: throws typed errors. */
export async function requireRole(...roles: AppRole[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new UnauthenticatedError();
  if (!roles.includes(user.role)) throw new ForbiddenError();
  return user;
}
