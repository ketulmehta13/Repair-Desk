import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/lib/auth.config";
import { decideAccess, isAppRole } from "@/lib/access";

// Next.js 16 renamed middleware.ts → proxy.ts (always Node runtime).
// This is the first line of defence only; every page, server action and route
// handler re-checks the role on the server via lib/authz.ts.
const { auth } = NextAuth(authConfig);

export default auth((req) => {
  const role = isAppRole(req.auth?.user?.role) ? req.auth.user.role : null;
  const { pathname, search } = req.nextUrl;
  const decision = decideAccess(role, pathname);

  switch (decision.type) {
    case "allow":
      return NextResponse.next();
    case "login": {
      const url = new URL("/login", req.nextUrl);
      url.searchParams.set("callbackUrl", pathname + search);
      return NextResponse.redirect(url);
    }
    case "redirect":
      return NextResponse.redirect(new URL(decision.to, req.nextUrl));
  }
});

export const config = {
  matcher: ["/admin/:path*", "/tech/:path*", "/login"],
};
