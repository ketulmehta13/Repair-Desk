import { StatusBadge } from "@/components/jobs/status-badge";
import { formatDateTime } from "@/lib/format";
import { statusTone } from "@/lib/jobs/status";
import type { TimelineEntry } from "@/lib/services/job-detail.service";
import { cn } from "@/lib/utils";

const DOT: Record<string, string> = {
  neutral: "bg-neutral",
  warning: "bg-warning",
  info: "bg-info",
  ready: "bg-ready",
  success: "bg-success",
  danger: "bg-danger",
};

const ACTOR_LABEL = { ADMIN: "Admin", TECHNICIAN: "Technician", CUSTOMER: "Customer", SYSTEM: "System" } as const;

/** Vertical status history, oldest at the top. */
export function StatusTimeline({ entries }: { entries: TimelineEntry[] }) {
  return (
    <ol className="relative space-y-6">
      {entries.map((e, i) => (
        <li key={e.id} className="relative flex gap-4">
          {i < entries.length - 1 && <span aria-hidden className="absolute top-5 left-[7px] h-[calc(100%+0.5rem)] w-px bg-border" />}
          <span aria-hidden className={cn("relative mt-1 size-[15px] shrink-0 rounded-full ring-4 ring-card", DOT[statusTone(e.toStatus)])} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <StatusBadge status={e.toStatus} />
              <time dateTime={new Date(e.createdAt).toISOString()} className="text-sm text-muted-foreground">
                {formatDateTime(e.createdAt)}
              </time>
            </div>
            <p className="mt-1 text-sm text-secondary-foreground">
              {e.actorName} <span className="text-muted-foreground">· {ACTOR_LABEL[e.actorType]}</span>
            </p>
            {e.note && <p className="mt-1 text-sm break-words text-muted-foreground">“{e.note}”</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
