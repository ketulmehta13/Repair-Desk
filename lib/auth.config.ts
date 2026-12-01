import type { NextAuthConfig } from "next-auth";
import { isAppRole } from "@/lib/access";
import { IDLE_TIMEOUT_SECONDS, isPastMaxSession } from "@/lib/session-policy";

/**
 * Provider-free Auth.js config. proxy.ts imports only this, so the request gate
 * just verifies the JWT and never pulls Prisma/bcrypt into its bundle.
 *
 * Session policy (staff handle customer data and payments, often on a shared
 * counter PC):
 *  - Idle timeout: maxAge is 30 min, and Auth.js re-signs the cookie with a fresh
 *    expiry on every request through proxy.ts, so it slides while the user works
 *    and dies 30 min after their last request.
 *  - Absolute cap: `loginAt` is stamped at sign-in; after 12h the jwt callback
 *    returns null, which makes Auth.js delete the session cookie.
 */
export const authConfig = {
  pages: { signIn: "/login", error: "/login" },
  session: {
    strategy: "jwt",
    maxAge: IDLE_TIMEOUT_SECONDS,
  },
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      const now = Math.floor(Date.now() / 1000);
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.picture = user.image ?? null;
        token.loginAt = now;
        return token;
      }
      // Sessions issued before this policy existed get their clock started now.
      token.loginAt ??= now;
      return isPastMaxSession(token.loginAt, now) ? null : token;
    },
    session({ session, token }) {
      if (typeof token.id === "string" && isAppRole(token.role)) {
        session.user.id = token.id;
        session.user.role = token.role;
      }
      return session;
    },
  },
} satisfies NextAuthConfig;
