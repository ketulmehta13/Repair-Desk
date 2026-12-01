"use client";

import { useActionState, useState } from "react";
import {
  Ban,
  CheckCircle2,
  ClipboardCheck,
  HandCoins,
  PackageCheck,
  Play,
  Send,
  ThumbsDown,
  ThumbsUp,
  Undo2,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, fieldError } from "@/components/common/form-field";
import { useActionToast } from "@/components/common/use-action-toast";
import { transitionJobAction } from "@/lib/actions/job-actions";
import { IDLE_STATE } from "@/lib/actions/state";
import { formatPaise } from "@/lib/format";
import type { JobStatus } from "@/lib/generated/prisma/enums";

type ExtraField = "diagnosisNotes" | "quoteAmount" | "diagnosisFee";

interface ActionConfig {
  label: string;
  title: string;
  description: (ctx: Ctx) => string;
  icon: LucideIcon;
  variant: "default" | "outline" | "destructive";
  fields: ExtraField[];
  noteLabel: string;
}

interface Ctx {
  jobNumber: string;
  payablePaise: number | null;
}

const ACTIONS: Partial<Record<JobStatus, ActionConfig>> = {
  DIAGNOSED: {
    label: "Mark diagnosed",
    title: "Record diagnosis",
    description: () => "Describe what's wrong. The customer will see this with the quote.",
    icon: ClipboardCheck,
    variant: "default",
    fields: ["diagnosisNotes"],
    noteLabel: "Internal note",
  },
  QUOTE_SENT: {
    label: "Send quote",
    title: "Send quote",
    description: () => "The customer gets a WhatsApp message to approve or reject it.",
    icon: Send,
    variant: "default",
    fields: ["quoteAmount", "diagnosisNotes"],
    noteLabel: "Internal note",
  },
  APPROVED: {
    label: "Approve quote",
    title: "Approve on the customer's behalf",
    description: () => "Use this when the customer approved in person or by phone.",
    icon: ThumbsUp,
    variant: "default",
    fields: [],
    noteLabel: "How did they approve?",
  },
  REJECTED: {
    label: "Reject quote",
    title: "Customer rejected the quote",
    description: () => "The device will be returned unrepaired.",
    icon: ThumbsDown,
    variant: "outline",
    fields: [],
    noteLabel: "Reason",
  },
  IN_REPAIR: {
    label: "Start repair",
    title: "Start repair",
    description: () => "Moves the job to In repair.",
    icon: Play,
    variant: "default",
    fields: [],
    noteLabel: "Note",
  },
  READY: {
    label: "Mark ready",
    title: "Mark ready for pickup",
    description: () => "The customer is told the device is ready and can pay online.",
    icon: Wrench,
    variant: "default",
    fields: [],
    noteLabel: "Note",
  },
  PAID: {
    label: "Record cash payment",
    title: "Record cash payment",
    description: (c) =>
      `Confirm you received ${c.payablePaise !== null ? formatPaise(c.payablePaise) : "the full amount"} in cash. Online payments are recorded automatically.`,
    icon: HandCoins,
    variant: "default",
    fields: [],
    noteLabel: "Receipt no. / note",
  },
  DELIVERED: {
    label: "Mark delivered",
    title: "Hand over device",
    description: () => "Confirms the customer collected the device.",
    icon: PackageCheck,
    variant: "default",
    fields: [],
    noteLabel: "Collected by",
  },
  RETURNED: {
    label: "Return device",
    title: "Return device unrepaired",
    description: () => "Optionally charge a diagnosis fee.",
    icon: Undo2,
    variant: "default",
    fields: ["diagnosisFee"],
    noteLabel: "Note",
  },
  CANCELLED: {
    label: "Cancel job",
    title: "Cancel this job?",
    description: (c) => `${c.jobNumber} will be closed. This can't be undone.`,
    icon: Ban,
    variant: "destructive",
    fields: [],
    noteLabel: "Reason",
  },
};

interface JobActionsProps {
  jobId: string;
  jobNumber: string;
  allowed: JobStatus[];
  payablePaise: number | null;
  hasAfterPhoto: boolean;
}

/** Buttons for exactly the transitions the server says this viewer may make. */
export function JobActions({ jobId, jobNumber, allowed, payablePaise, hasAfterPhoto }: JobActionsProps) {
  const actions = allowed.filter((s) => ACTIONS[s]);
  if (actions.length === 0) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <CheckCircle2 className="size-4" aria-hidden /> No actions available for you at this stage.
      </p>
    );
  }
  return (
    <div className="flex flex-wrap gap-3">
      {actions.map((to) => (
        <TransitionDialog
          key={to}
          jobId={jobId}
          to={to}
          config={ACTIONS[to]!}
          ctx={{ jobNumber, payablePaise }}
          blockedReason={to === "READY" && !hasAfterPhoto ? "Upload an after-repair photo first." : undefined}
        />
      ))}
    </div>
  );
}

function TransitionDialog({
  jobId,
  to,
  config,
  ctx,
  blockedReason,
}: {
  jobId: string;
  to: JobStatus;
  config: ActionConfig;
  ctx: Ctx;
  blockedReason?: string;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(transitionJobAction.bind(null, jobId, to), IDLE_STATE);
  useActionToast(state, () => setOpen(false));
  const Icon = config.icon;
  const err = (n: string) => fieldError(state, n);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={config.variant} disabled={!!blockedReason} title={blockedReason}>
          <Icon aria-hidden /> {config.label}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form action={formAction} className="space-y-5">
          <DialogHeader>
            <DialogTitle>{config.title}</DialogTitle>
            <DialogDescription>{config.description(ctx)}</DialogDescription>
          </DialogHeader>

          {config.fields.includes("quoteAmount") && (
            <Field label="Quote amount (₹)" htmlFor={`${to}-quoteAmount`} error={err("quoteAmount")} required>
              <Input id={`${to}-quoteAmount`} name="quoteAmount" inputMode="decimal" placeholder="2499" className="h-10" autoFocus />
            </Field>
          )}
          {config.fields.includes("diagnosisNotes") && (
            <Field label="Diagnosis" htmlFor={`${to}-diagnosisNotes`} error={err("diagnosisNotes")}>
              <Textarea id={`${to}-diagnosisNotes`} name="diagnosisNotes" rows={3} placeholder="e.g. Display connector damaged; needs new screen." />
            </Field>
          )}
          {config.fields.includes("diagnosisFee") && (
            <Field label="Diagnosis fee (₹)" htmlFor={`${to}-diagnosisFee`} error={err("diagnosisFee")} hint="Leave empty for no fee">
              <Input id={`${to}-diagnosisFee`} name="diagnosisFee" inputMode="decimal" placeholder="200" className="h-10" />
            </Field>
          )}
          <Field label={config.noteLabel} htmlFor={`${to}-note`} error={err("note")} hint="Optional · saved on the timeline">
            <Input id={`${to}-note`} name="note" className="h-10" maxLength={500} />
          </Field>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Back
            </Button>
            <Button type="submit" variant={config.variant === "destructive" ? "destructive" : "default"} disabled={pending}>
              {config.label}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
