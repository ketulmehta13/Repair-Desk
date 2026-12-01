import Link from "next/link";
import { FileQuestion } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/empty-state";

export default function NotFound() {
  return (
    <main className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-md rounded-xl border bg-card shadow-card">
        <EmptyState
          icon={FileQuestion}
          title="Page not found"
          description="The page you're looking for doesn't exist or you don't have access to it."
          action={
            <Button asChild>
              <Link href="/">Back to RepairDesk</Link>
            </Button>
          }
        />
      </div>
    </main>
  );
}
