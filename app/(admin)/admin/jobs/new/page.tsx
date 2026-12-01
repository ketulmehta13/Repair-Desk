import type { Metadata } from "next";
import { ClipboardPlus } from "lucide-react";
import { ComingSoon } from "@/components/layout/coming-soon";

export const metadata: Metadata = { title: "New job" };

export default function NewJobPage() {
  return <ComingSoon title="New job" icon={ClipboardPlus} phase={3} description="Find or create the customer by phone, add device details and assign a technician." />;
}
