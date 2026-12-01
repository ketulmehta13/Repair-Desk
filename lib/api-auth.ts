import "server-only";
import { NextResponse } from "next/server";
import { getCurrentUser, type CurrentUser } from "@/lib/authz";

/** For route handlers (not covered by proxy.ts page matching): admin or an error response. */
export async function requireAdminApi(): Promise<{ admin: CurrentUser } | { response: NextResponse }> {
  const user = await getCurrentUser();
  if (!user) return { response: NextResponse.json({ error: { code: "UNAUTHENTICATED", message: "Please sign in." } }, { status: 401 }) };
  if (user.role !== "ADMIN") return { response: NextResponse.json({ error: { code: "FORBIDDEN", message: "Admins only." } }, { status: 403 }) };
  return { admin: user };
}
