import { AppShell } from "@/components/layout/app-shell";
import { requireRolePage } from "@/lib/authz";

export default async function TechLayout({ children }: LayoutProps<"/tech">) {
  const user = await requireRolePage("TECHNICIAN");
  return <AppShell user={user}>{children}</AppShell>;
}
