"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { useActionToast } from "@/components/common/use-action-toast";
import { assignTechnicianAction } from "@/lib/actions/job-actions";
import { IDLE_STATE } from "@/lib/actions/state";

interface AssignTechnicianProps {
  jobId: string;
  currentId: string | null;
  technicians: { id: string; name: string }[];
}

export function AssignTechnician({ jobId, currentId, technicians }: AssignTechnicianProps) {
  const [state, formAction, pending] = useActionState(assignTechnicianAction.bind(null, jobId), IDLE_STATE);
  useActionToast(state);

  return (
    // Stacked: the side column is narrow, and technician names need the full width.
    <form action={formAction} className="space-y-2">
      <NativeSelect
        name="technicianId"
        defaultValue={currentId ?? "unassigned"}
        aria-label="Assigned technician"
        key={currentId ?? "none"}
      >
        <option value="unassigned">Unassigned</option>
        {technicians.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </NativeSelect>
      <Button type="submit" variant="outline" className="h-10 w-full" disabled={pending}>
        Save assignment
      </Button>
    </form>
  );
}
