import type { Metadata } from "next";
import { Wrench } from "lucide-react";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { callbackUrl, reason } = await searchParams;
  // ?reason=idle is set by the 30-minute inactivity sign-out; a redirect from a
  // protected page (callbackUrl present) means the session had expired.
  const notice =
    reason === "idle"
      ? "You were signed out after 30 minutes of inactivity. Please sign in again."
      : typeof callbackUrl === "string"
        ? "Your session has ended. Please sign in to continue."
        : null;

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-12">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <span className="mb-6 flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-card">
            <Wrench className="size-6" aria-hidden />
          </span>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Log in to RepairDesk</h1>
          <p className="mt-2 text-sm text-muted-foreground">Welcome back! Please enter your details.</p>
        </div>
        {notice && (
          <p role="status" className="mb-4 rounded-lg bg-info-soft px-4 py-3 text-sm text-info">
            {notice}
          </p>
        )}
        <div className="rounded-xl border bg-card p-6 shadow-card sm:p-8">
          <LoginForm callbackUrl={typeof callbackUrl === "string" ? callbackUrl : undefined} />
        </div>
        <p className="mt-6 text-center text-sm text-muted-foreground">
          Technician accounts are created by the shop admin.
        </p>
      </div>
    </main>
  );
}
