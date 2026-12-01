import "server-only";
import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { authConfig } from "@/lib/auth.config";
import { db } from "@/lib/db";
import { rateLimiter } from "@/lib/integrations/rate-limit";
import { logger } from "@/lib/logger";
import { loginSchema } from "@/lib/validations/auth";

export class RateLimitedSignin extends CredentialsSignin {
  code = "rate_limited";
}

// A real bcrypt hash of a random string. Comparing against it when the email is
// unknown keeps response time constant, so attackers can't enumerate accounts.
const DUMMY_HASH = "$2b$12$O8t8CwrpQd/D7RZwXOu4.OJCnuMm3T2c4FO5zjZebjB3/5ZPunGy2";

function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  return forwarded?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  logger: {
    // A rejected login is expected behaviour (already logged in `authorize` as
    // auth.login.failed / rate_limited), not a server error, so skip Auth.js's stack trace.
    error(error) {
      if (error instanceof CredentialsSignin) return;
      logger.error("auth.error", { error });
    },
  },
  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      // Rate limiting lives here, not in the login form's server action, because
      // /api/auth/callback/credentials can be POSTed to directly.
      async authorize(credentials, request) {
        const ip = clientIp(request);
        const rl = await rateLimiter().limit("login", ip);
        if (!rl.success) {
          logger.warn("auth.login.rate_limited", { ip });
          throw new RateLimitedSignin();
        }

        const parsed = loginSchema.safeParse(credentials);
        if (!parsed.success) return null;
        const { email, password } = parsed.data;

        const user = await db.user.findUnique({ where: { email } });
        const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);

        if (!user || !valid || !user.isActive) {
          logger.info("auth.login.failed", { ip, reason: !user || !valid ? "bad_credentials" : "inactive" });
          return null;
        }

        logger.info("auth.login.success", { userId: user.id, role: user.role });
        return {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.avatarUrl,
          role: user.role,
        };
      },
    }),
  ],
});
