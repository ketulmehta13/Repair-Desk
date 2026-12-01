"use client";

import { useActionState, useState, useTransition } from "react";
import { CreditCard, Loader2, MessageCircle, ThumbsDown, ThumbsUp } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field, fieldError } from "@/components/common/form-field";
import { useActionToast } from "@/components/common/use-action-toast";
import { decideQuoteAction, payNowAction, requestOtpAction, verifyOtpAction } from "@/lib/actions/tracking-actions";
import { IDLE_STATE } from "@/lib/actions/state";
import { formatPaise } from "@/lib/format";

interface CustomerActionsProps {
  token: string;
  status: "QUOTE_SENT" | "READY";
  verified: boolean;
  maskedPhone: string;
  amountPaise: number | null;
}

/** OTP gate, then approve/reject (quote) or pay (ready). Every step is re-checked on the server. */
export function CustomerActions({ token, status, verified, maskedPhone, amountPaise }: CustomerActionsProps) {
  if (!verified) return <OtpGate token={token} status={status} maskedPhone={maskedPhone} />;
  return status === "QUOTE_SENT" ? <QuoteDecision token={token} /> : <PayNow token={token} amountPaise={amountPaise} />;
}

function OtpGate({ token, status, maskedPhone }: { token: string; status: "QUOTE_SENT" | "READY"; maskedPhone: string }) {
  const [codeSent, setCodeSent] = useState(false);
  const [sending, startSending] = useTransition();
  const [state, verify, verifying] = useActionState(verifyOtpAction.bind(null, token), IDLE_STATE);
  useActionToast(state);

  function send() {
    startSending(async () => {
      const result = await requestOtpAction(token);
      if (result.status === "success") {
        setCodeSent(true);
        toast.success(result.message);
      } else if (result.status === "error") {
        toast.error(result.message);
      }
    });
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-secondary-foreground">
        To {status === "QUOTE_SENT" ? "approve or decline the quote" : "pay online"}, confirm it&apos;s you with a code sent on WhatsApp to{" "}
        <span className="font-medium tabular-nums">{maskedPhone}</span>.
      </p>
      {!codeSent ? (
        <Button onClick={send} disabled={sending} className="h-11 w-full">
          {sending ? <Loader2 className="animate-spin" aria-hidden /> : <MessageCircle aria-hidden />}
          Send code on WhatsApp
        </Button>
      ) : (
        <form action={verify} className="space-y-3">
          <Field label="6-digit code" htmlFor="otp-code" error={fieldError(state, "code")}>
            <Input
              id="otp-code"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="\d{6}"
              maxLength={6}
              placeholder="••••••"
              className="h-11 text-center text-lg tracking-[0.5em]"
              autoFocus
            />
          </Field>
          <Button type="submit" disabled={verifying} className="h-11 w-full">
            {verifying && <Loader2 className="animate-spin" aria-hidden />}
            Verify
          </Button>
          <Button type="button" variant="ghost" onClick={send} disabled={sending} className="w-full">
            Resend code
          </Button>
        </form>
      )}
    </div>
  );
}

function QuoteDecision({ token }: { token: string }) {
  const [approveState, approve, approving] = useActionState(decideQuoteAction.bind(null, token, "APPROVED"), IDLE_STATE);
  const [rejectState, reject, rejecting] = useActionState(decideQuoteAction.bind(null, token, "REJECTED"), IDLE_STATE);
  useActionToast(approveState);
  useActionToast(rejectState);
  const busy = approving || rejecting;

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <form action={approve}>
        <Button type="submit" className="h-11 w-full" disabled={busy}>
          {approving ? <Loader2 className="animate-spin" aria-hidden /> : <ThumbsUp aria-hidden />} Approve quote
        </Button>
      </form>
      <form action={reject}>
        <Button type="submit" variant="outline" className="h-11 w-full" disabled={busy}>
          {rejecting ? <Loader2 className="animate-spin" aria-hidden /> : <ThumbsDown aria-hidden />} Decline
        </Button>
      </form>
    </div>
  );
}

function PayNow({ token, amountPaise }: { token: string; amountPaise: number | null }) {
  const [state, pay, paying] = useActionState(() => payNowAction(token), IDLE_STATE);
  useActionToast(state);
  return (
    <form action={pay}>
      <Button type="submit" className="h-11 w-full" disabled={paying}>
        {paying ? <Loader2 className="animate-spin" aria-hidden /> : <CreditCard aria-hidden />}
        Pay {amountPaise !== null ? formatPaise(amountPaise) : ""} now
      </Button>
      <p className="mt-2 text-center text-xs text-muted-foreground">Secure checkout by Razorpay · UPI, cards, netbanking</p>
    </form>
  );
}
