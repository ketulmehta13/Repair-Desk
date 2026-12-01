import { ToneBadge } from "@/components/common/tone-badge";
import { JOB_STATUS_META, type JobStatus } from "@/lib/jobs/status";

export function StatusBadge({ status, className }: { status: JobStatus; className?: string }) {
  const meta = JOB_STATUS_META[status];
  return (
    <ToneBadge tone={meta.tone} dot className={className}>
      {meta.label}
    </ToneBadge>
  );
}
