"use client";

import { useEffect, useEffectEvent, useRef } from "react";
import { toast } from "sonner";
import type { ActionState } from "@/lib/actions/state";

/** Shows a toast whenever a server action finishes, and runs onSuccess (e.g. close a dialog). */
export function useActionToast(state: ActionState, onSuccess?: () => void) {
  const seen = useRef(state);
  // Always calls the latest onSuccess without re-running the effect when it changes.
  const handleSuccess = useEffectEvent(() => onSuccess?.());

  useEffect(() => {
    if (state === seen.current) return;
    seen.current = state;
    if (state.status === "success") {
      toast.success(state.message);
      handleSuccess();
    } else if (state.status === "error") {
      toast.error(state.message);
    }
  }, [state]);
}
