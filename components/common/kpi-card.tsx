import { ArrowDown, ArrowUp, MoreVertical } from "lucide-react";
import { ToneBadge } from "@/components/common/tone-badge";
import { cn } from "@/lib/utils";

interface KpiCardProps {
  label: string;
  value: string | number;
  /** % change vs the comparison period; null hides the pill (no baseline). */
  trend?: number | null;
  trendLabel?: string;
  /** For metrics where going down is good (e.g. avg repair days). */
  invertTrend?: boolean;
  className?: string;
}

export function KpiCard({ label, value, trend, trendLabel = "vs last week", invertTrend, className }: KpiCardProps) {
  const hasTrend = trend !== undefined && trend !== null;
  const up = hasTrend && trend >= 0;
  const good = invertTrend ? !up : up;

  return (
    <div className={cn("rounded-xl border bg-card p-5 shadow-card", className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-sm font-medium text-muted-foreground">{label}</p>
        <MoreVertical className="size-4 text-muted-foreground/70" aria-hidden />
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-2">
        <p className="text-3xl leading-none font-semibold tracking-tight text-foreground tabular-nums">{value}</p>
        {hasTrend && (
          <span className="flex items-center gap-1.5">
            <ToneBadge tone={good ? "success" : "danger"} className="gap-0.5">
              {up ? <ArrowUp className="size-3" aria-hidden /> : <ArrowDown className="size-3" aria-hidden />}
              {Math.abs(trend)}%
            </ToneBadge>
            <span className="text-xs text-muted-foreground">{trendLabel}</span>
          </span>
        )}
      </div>
    </div>
  );
}
