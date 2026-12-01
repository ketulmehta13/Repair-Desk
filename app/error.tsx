"use client";

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/empty-state";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    // Server errors are already logged server-side; this captures client-side ones.
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-[60dvh] items-center justify-center px-4">
      <div className="w-full max-w-md rounded-xl border bg-card shadow-card">
        <EmptyState
          icon={AlertTriangle}
          title="Something went wrong"
          description={
            error.digest
              ? `An unexpected error occurred. Reference: ${error.digest}`
              : "An unexpected error occurred. Please try again."
          }
          action={<Button onClick={reset}>Try again</Button>}
        />
      </div>
    </main>
  );
}
