"use client";

import { useActionState, useState, useTransition } from "react";
import { Pencil, Plus, Power, PowerOff } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Field, fieldError, fieldValue } from "@/components/common/form-field";
import { useActionToast } from "@/components/common/use-action-toast";
import {
  createTechnicianAction,
  setTechnicianActiveAction,
  updateCustomerAction,
  updateTechnicianAction,
} from "@/lib/actions/people-actions";
import { IDLE_STATE } from "@/lib/actions/state";

// ─── Customer ───────────────────────────────────────────────────────────────

export function EditCustomerDialog({ customer }: { customer: { id: string; name: string; phone: string; email: string | null } }) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState(updateCustomerAction.bind(null, customer.id), IDLE_STATE);
  useActionToast(state, () => setOpen(false));
  const err = (n: string) => fieldError(state, n);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Pencil aria-hidden /> Edit
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form action={formAction} className="space-y-5">
          <DialogHeader>
            <DialogTitle>Edit customer</DialogTitle>
            <DialogDescription>WhatsApp updates go to this mobile number.</DialogDescription>
          </DialogHeader>
          <Field label="Name" htmlFor="c-name" error={err("name")} required>
            <Input id="c-name" name="name" className="h-10" defaultValue={fieldValue(state, "name", customer.name)} />
          </Field>
          <Field label="Mobile number" htmlFor="c-phone" error={err("phone")} required>
            <Input id="c-phone" name="phone" type="tel" inputMode="numeric" className="h-10" defaultValue={fieldValue(state, "phone", customer.phone)} />
          </Field>
          <Field label="Email" htmlFor="c-email" error={err("email")} hint="Optional">
            <Input id="c-email" name="email" type="email" className="h-10" defaultValue={fieldValue(state, "email", customer.email)} />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ─── Technician ─────────────────────────────────────────────────────────────

interface TechnicianLite {
  id: string;
  name: string;
  email: string;
  avatarUrl: string | null;
}

/** Add (no technician passed) or edit a technician. */
export function TechnicianDialog({ technician }: { technician?: TechnicianLite }) {
  const editing = Boolean(technician);
  const [open, setOpen] = useState(false);
  const action = technician ? updateTechnicianAction.bind(null, technician.id) : createTechnicianAction;
  const [state, formAction, pending] = useActionState(action, IDLE_STATE);
  useActionToast(state, () => setOpen(false));
  const err = (n: string) => fieldError(state, n);
  const prefix = technician ? `t-${technician.id}` : "t-new";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {editing ? (
          <Button variant="ghost" size="icon" aria-label={`Edit ${technician!.name}`} title="Edit">
            <Pencil aria-hidden />
          </Button>
        ) : (
          <Button>
            <Plus aria-hidden /> Add technician
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <form action={formAction} className="space-y-5">
          <DialogHeader>
            <DialogTitle>{editing ? `Edit ${technician!.name}` : "Add technician"}</DialogTitle>
            <DialogDescription>
              {editing ? "Leave the password empty to keep the current one." : "They sign in with this email and password."}
            </DialogDescription>
          </DialogHeader>
          <Field label="Full name" htmlFor={`${prefix}-name`} error={err("name")} required>
            <Input id={`${prefix}-name`} name="name" className="h-10" defaultValue={fieldValue(state, "name", technician?.name)} />
          </Field>
          <Field label="Email" htmlFor={`${prefix}-email`} error={err("email")} required>
            <Input id={`${prefix}-email`} name="email" type="email" autoComplete="off" className="h-10" defaultValue={fieldValue(state, "email", technician?.email)} />
          </Field>
          <Field
            label={editing ? "New password" : "Password"}
            htmlFor={`${prefix}-password`}
            error={err("password")}
            hint="At least 8 characters"
            required={!editing}
          >
            <Input id={`${prefix}-password`} name="password" type="password" autoComplete="new-password" className="h-10" />
          </Field>
          <Field label="Photo URL" htmlFor={`${prefix}-avatar`} error={err("avatarUrl")} hint="Optional · a generated avatar is used otherwise">
            <Input
              id={`${prefix}-avatar`}
              name="avatarUrl"
              type="url"
              placeholder="https://"
              className="h-10"
              // Don't show the auto-generated avatar URL as if the admin had typed it.
              defaultValue={fieldValue(state, "avatarUrl", technician?.avatarUrl?.includes("dicebear") ? "" : technician?.avatarUrl)}
            />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {editing ? "Save" : "Add technician"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function TechnicianStatusButton({
  technician,
  isActive,
  openJobs,
}: {
  technician: { id: string; name: string };
  isActive: boolean;
  openJobs: number;
}) {
  const [pending, startTransition] = useTransition();

  function apply() {
    startTransition(async () => {
      const result = await setTechnicianActiveAction(technician.id, !isActive);
      if (result.status === "success") toast.success(result.message);
      else if (result.status === "error") toast.error(result.message);
    });
  }

  if (!isActive) {
    return (
      <Button variant="ghost" size="icon" onClick={apply} disabled={pending} aria-label={`Reactivate ${technician.name}`} title="Reactivate">
        <Power aria-hidden />
      </Button>
    );
  }

  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          disabled={pending}
          aria-label={`Deactivate ${technician.name}`}
          title="Deactivate"
          className="hover:bg-danger-soft hover:text-danger"
        >
          <PowerOff aria-hidden />
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Deactivate {technician.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            They&apos;ll be signed out and can&apos;t log in. Their job history is kept, and you can reactivate them later.
            {openJobs > 0 && ` They still have ${openJobs} open job${openJobs === 1 ? "" : "s"} to reassign.`}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={apply} className="bg-destructive text-white hover:bg-destructive/90">
            Deactivate
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
