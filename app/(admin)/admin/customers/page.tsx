import type { Metadata } from "next";
import { Users } from "lucide-react";
import { ComingSoon } from "@/components/layout/coming-soon";

export const metadata: Metadata = { title: "Customers" };

export default function CustomersPage() {
  return <ComingSoon title="Customers" icon={Users} phase={3} description="Customer list with total jobs and total spent, plus job history." />;
}
