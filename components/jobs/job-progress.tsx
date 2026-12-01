import { cn } from "@/lib/utils";
import { getJobProgress, statusTone, type JobStatus } from "@/lib/jobs/status";

export function JobProgress({ status, className }: { status: JobStatus; className?: string }) {
  const value = getJobProgress(status);
  const failed = statusTone(status) === "danger";
  return (
    <div className={cn("flex min-w-28 items-center gap-3", className)}>
      <div
        role="progressbar"
        aria-valuenow={value}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Job progress"
        className="h-2 flex-1 overflow-hidden rounded-full bg-muted"
      >
        <div
          className={cn("h-full rounded-full transition-[width]", failed ? "bg-danger/60" : "bg-primary")}
          style={{ width: `${value}%` }}
        />
      </div>
      <span className="w-9 text-right text-sm font-medium text-secondary-foreground tabular-nums">{value}%</span>
    </div>
  );
}
