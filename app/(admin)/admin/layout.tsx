import { AppShell } from "@/components/layout/app-shell";
import { requireRolePage } from "@/lib/authz";

export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  // Server-side role check in addition to proxy.ts (defence in depth).
  const user = await requireRolePage("ADMIN");
  return <AppShell user={user}>{children}</AppShell>;
}
