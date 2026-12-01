import type { DefaultSession } from "next-auth";
import type { AppRole } from "@/lib/access";

declare module "next-auth" {
  interface User {
    role: AppRole;
  }

  interface Session {
    user: {
      id: string;
      role: AppRole;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: AppRole;
    /** Epoch seconds of sign-in; enforces the 12h maximum session length. */
    loginAt?: number;
  }
}
