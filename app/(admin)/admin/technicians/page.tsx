import type { Metadata } from "next";
import { UserCog } from "lucide-react";
import { ComingSoon } from "@/components/layout/coming-soon";

export const metadata: Metadata = { title: "Technicians" };

export default function TechniciansPage() {
  return <ComingSoon title="Technicians" icon={UserCog} phase={3} description="Add, edit and deactivate technicians and see their workload." />;
}
