"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import type { AppRole } from "@/lib/access";
import { NAV_ITEMS, isNavItemActive } from "./nav-config";

export function SidebarNav({ role }: { role: AppRole }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {NAV_ITEMS[role].map((item) => {
        const active = isNavItemActive(item, pathname);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex h-10 items-center gap-3 rounded-lg px-3 text-[15px] font-medium text-secondary-foreground transition-colors hover:bg-accent",
              active && "bg-primary-light text-primary-light-foreground hover:bg-primary-light",
            )}
          >
            <Icon className={cn("size-5", active ? "text-primary" : "text-muted-foreground")} aria-hidden />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
