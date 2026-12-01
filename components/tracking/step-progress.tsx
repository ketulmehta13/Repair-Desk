import { Check } from "lucide-react";
import type { JobStatus } from "@/lib/jobs/status";
import { cn } from "@/lib/utils";

const STEPS = ["Received", "Diagnosed", "Quote", "Repair", "Ready", "Collected"] as const;

/** Which step each status has *reached* (index into STEPS). */
const REACHED: Record<JobStatus, number> = {
  RECEIVED: 0,
  DIAGNOSED: 1,
  QUOTE_SENT: 2,
  APPROVED: 2,
  REJECTED: 2,
  CANCELLED: 0,
  IN_REPAIR: 3,
  READY: 4,
  PAID: 4,
  DELIVERED: 5,
  RETURNED: 5,
};

/** Horizontal step indicator for the customer tracking page. */
export function StepProgress({ status }: { status: JobStatus }) {
  const reached = REACHED[status];
  const stopped = status === "CANCELLED" || status === "REJECTED";
  return (
    <ol className="flex items-start" aria-label="Repair progress">
      {STEPS.map((label, i) => {
        const done = i < reached || (i === reached && (status === "DELIVERED" || status === "RETURNED"));
        const current = i === reached && !done;
        return (
          <li key={label} className="flex flex-1 flex-col items-center gap-1.5 text-center" aria-current={current ? "step" : undefined}>
            <div className="flex w-full items-center">
              <span className={cn("h-0.5 flex-1", i === 0 ? "invisible" : i <= reached ? "bg-primary" : "bg-border")} />
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-full border-2 text-xs font-semibold",
                  done && "border-primary bg-primary text-primary-foreground",
                  current && !stopped && "border-primary bg-primary-light text-primary-light-foreground",
                  current && stopped && "border-danger bg-danger-soft text-danger",
                  !done && !current && "border-border bg-card text-muted-foreground",
                )}
              >
                {done ? <Check className="size-3.5" aria-hidden /> : i + 1}
              </span>
              <span className={cn("h-0.5 flex-1", i === STEPS.length - 1 ? "invisible" : i < reached ? "bg-primary" : "bg-border")} />
            </div>
            <span className={cn("text-[11px] leading-tight sm:text-xs", current || done ? "font-medium text-foreground" : "text-muted-foreground")}>
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
