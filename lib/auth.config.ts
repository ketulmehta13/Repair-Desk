import type { NextAuthConfig } from "next-auth";
import { isAppRole } from "@/lib/access";

/**
 * Provider-free Auth.js config. proxy.ts imports only this, so the request gate
 * just verifies the JWT and never pulls Prisma/bcrypt into its bundle.
 */
export const authConfig = {
  pages: { signIn: "/login", error: "/login" },
  session: {
    strategy: "jwt",
    // One working day; staff re-login each morning.
    maxAge: 12 * 60 * 60,
  },
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.picture = user.image ?? null;
      }
      return token;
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
