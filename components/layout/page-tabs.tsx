import Link from "next/link";
import { cn } from "@/lib/utils";

export interface PageTab {
  label: string;
  href: string;
  active: boolean;
  count?: number;
}

/** URL-driven tabs with the primary underline on the active tab. Server-rendered, no client JS. */
export function PageTabs({ tabs, className }: { tabs: PageTab[]; className?: string }) {
  return (
    <div className={cn("border-b", className)}>
      <nav aria-label="Tabs" className="-mb-px flex gap-6 overflow-x-auto">
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            scroll={false}
            aria-current={tab.active ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-2 border-b-2 border-transparent px-1 pb-3 text-sm font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:border-border hover:text-foreground",
              tab.active && "border-primary text-primary-light-foreground hover:border-primary hover:text-primary-light-foreground",
            )}
          >
            {tab.label}
            {tab.count !== undefined && (
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-xs font-medium tabular-nums",
                  tab.active ? "bg-primary-light text-primary-light-foreground" : "bg-muted text-secondary-foreground",
                )}
              >
                {tab.count}
              </span>
            )}
          </Link>
        ))}
      </nav>
    </div>
  );
}
