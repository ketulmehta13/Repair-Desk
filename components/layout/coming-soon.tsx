import type { LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/common/empty-state";
import { PageHeader } from "./page-header";

/** Placeholder for sections scheduled in a later build phase. */
export function ComingSoon({ title, icon, phase, description }: { title: string; icon: LucideIcon; phase: number; description: string }) {
  return (
    <div className="space-y-6">
      <PageHeader title={title} />
      <section className="rounded-xl border bg-card shadow-card">
        <EmptyState icon={icon} title={`Coming in phase ${phase}`} description={description} />
      </section>
    </div>
  );
}
