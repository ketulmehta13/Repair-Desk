"use server";

import { AuthError, CredentialsSignin } from "next-auth";
import { signIn, signOut } from "@/lib/auth";
import { safeCallbackPath } from "@/lib/access";
import { loginSchema } from "@/lib/validations/auth";

export interface LoginState {
  error?: string;
  fieldErrors?: Partial<Record<"email" | "password", string>>;
  email?: string;
}

export async function login(_prev: LoginState, formData: FormData): Promise<LoginState> {
  const parsed = loginSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
    callbackUrl: formData.get("callbackUrl") ?? undefined,
  });

  if (!parsed.success) {
    const fields = parsed.error.flatten().fieldErrors;
    return {
      fieldErrors: { email: fields.email?.[0], password: fields.password?.[0] },
      email: String(formData.get("email") ?? ""),
    };
  }

  const { email, password, callbackUrl } = parsed.data;

  try {
    // "/" resolves the role-specific home; a validated same-origin callback wins if present.
    await signIn("credentials", { email, password, redirectTo: safeCallbackPath(callbackUrl) ?? "/" });
    return {};
  } catch (error) {
    if (error instanceof CredentialsSignin) {
      return error.code === "rate_limited"
        ? { error: "Too many login attempts. Please wait a minute and try again.", email }
        : { error: "Incorrect email or password.", email };
    }
    if (error instanceof AuthError) {
      return { error: "Sign-in failed. Please try again.", email };
    }
    // signIn() succeeds by throwing Next's redirect — it must propagate.
    throw error;
  }
}

export async function logout() {
  await signOut({ redirectTo: "/login" });
}

/** Called by the browser idle timer after 30 minutes of inactivity. */
export async function idleLogout() {
  await signOut({ redirectTo: "/login?reason=idle" });
}

/**
 * Keep-alive for an active user who isn't making requests (e.g. reading a long
 * job page). The POST goes through proxy.ts, which re-signs the session cookie
 * with a fresh 30-minute expiry; the action itself has nothing to do.
 */
export async function keepSessionAlive(): Promise<void> {}
