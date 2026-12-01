import type { Metadata } from "next";
import { Wrench } from "lucide-react";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { callbackUrl } = await searchParams;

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
