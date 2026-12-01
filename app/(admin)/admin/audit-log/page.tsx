import type { Metadata } from "next";
import { History } from "lucide-react";
import { ComingSoon } from "@/components/layout/coming-soon";

export const metadata: Metadata = { title: "Audit log" };

export default function AuditLogPage() {
  return <ComingSoon title="Audit log" icon={History} phase={7} description="Every status change and admin action, who did it and when." />;
}
