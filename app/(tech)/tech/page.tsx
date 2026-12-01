import type { Metadata } from "next";
import { KanbanSquare } from "lucide-react";
import { ComingSoon } from "@/components/layout/coming-soon";

export const metadata: Metadata = { title: "My jobs" };

export default function TechHomePage() {
  return (
    <ComingSoon
      title="My jobs"
      icon={KanbanSquare}
      phase={4}
      description="Your assigned jobs as a board grouped by status: diagnose, quote and move jobs along."
    />
  );
}
