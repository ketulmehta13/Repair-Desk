import {
  BarChart3,
  ClipboardList,
  History,
  KanbanSquare,
  LayoutDashboard,
  UserCog,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { AppRole } from "@/lib/access";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** Match only the exact path (for section roots like /admin). */
  exact?: boolean;
}

export const NAV_ITEMS: Record<AppRole, NavItem[]> = {
  ADMIN: [
    { label: "Dashboard", href: "/admin", icon: LayoutDashboard, exact: true },
    { label: "Jobs", href: "/admin/jobs", icon: ClipboardList },
    { label: "Customers", href: "/admin/customers", icon: Users },
    { label: "Technicians", href: "/admin/technicians", icon: UserCog },
    { label: "Reports", href: "/admin/reports", icon: BarChart3 },
    { label: "Audit log", href: "/admin/audit-log", icon: History },
  ],
  // Not exact: /tech/jobs/[id] should keep "My jobs" highlighted.
  TECHNICIAN: [{ label: "My jobs", href: "/tech", icon: KanbanSquare }],
};

export function isNavItemActive(item: NavItem, pathname: string): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
