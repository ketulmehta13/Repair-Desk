"use client";

import { useActionState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useActionToast } from "@/components/common/use-action-toast";
import { mockCompletePaymentAction } from "@/lib/actions/tracking-actions";
import { IDLE_STATE } from "@/lib/actions/state";

export function MockPayForm({ linkId, amountLabel }: { linkId: string; amountLabel: string }) {
  const [state, action, pending] = useActionState(() => mockCompletePaymentAction(linkId), IDLE_STATE);
  useActionToast(state);
  return (
    <form action={action} className="mt-6">
      <Button type="submit" className="h-11 w-full" disabled={pending}>
        {pending && <Loader2 className="animate-spin" aria-hidden />}
        Pay {amountLabel} (test)
      </Button>
    </form>
  );
}
