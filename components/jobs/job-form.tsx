"use client";

import { useActionState, useState, useTransition } from "react";
import Link from "next/link";
import { Loader2, UserCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { Field, fieldError, fieldValue } from "@/components/common/form-field";
import { useActionToast } from "@/components/common/use-action-toast";
import { lookupCustomerAction } from "@/lib/actions/job-actions";
import { IDLE_STATE, type ActionState } from "@/lib/actions/state";
import { DEVICE_LABELS } from "./device-icon";

export interface JobFormDefaults {
  deviceType?: string;
  brand?: string;
  model?: string;
  serialOrImei?: string | null;
  problemDescription?: string;
  accessoriesReceived?: string | null;
  /** YYYY-MM-DD */
  expectedReadyAt?: string | null;
}

interface JobFormProps {
  mode: "create" | "edit";
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  technicians?: { id: string; name: string }[];
  defaults?: JobFormDefaults;
  cancelHref: string;
}

export function JobForm({ mode, action, technicians = [], defaults = {}, cancelHref }: JobFormProps) {
  const [state, formAction, pending] = useActionState(action, IDLE_STATE);
  useActionToast(state);

  const err = (name: string) => fieldError(state, name);
  const val = (name: string, fallback?: string | null) => fieldValue(state, name, fallback);
  const invalid = (name: string) => ({ "aria-invalid": !!err(name), "aria-describedby": `${name}-msg` });

  return (
    <form action={formAction} className="space-y-6" noValidate>
      {mode === "create" && <CustomerSection state={state} />}

      <section className="rounded-xl border bg-card p-5 shadow-card sm:p-6">
        <h2 className="text-base font-semibold text-foreground">Device</h2>
        <p className="mb-5 text-sm text-muted-foreground">What the customer handed over.</p>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Device type" htmlFor="deviceType" error={err("deviceType")} required>
            {/* <select defaultValue> only applies on mount, so key on the restored value to
                remount it after a failed submit (text inputs don't need this). */}
            <NativeSelect
              key={`deviceType-${val("deviceType", defaults.deviceType ?? "PHONE")}`}
              id="deviceType"
              name="deviceType"
              defaultValue={val("deviceType", defaults.deviceType ?? "PHONE")}
              {...invalid("deviceType")}
            >
              {Object.entries(DEVICE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field label="Brand" htmlFor="brand" error={err("brand")} required>
            <Input id="brand" name="brand" placeholder="e.g. Samsung" className="h-10" defaultValue={val("brand", defaults.brand)} {...invalid("brand")} />
          </Field>
          <Field label="Model" htmlFor="model" error={err("model")} required>
            <Input id="model" name="model" placeholder="e.g. Galaxy S23" className="h-10" defaultValue={val("model", defaults.model)} {...invalid("model")} />
          </Field>
          <Field label="Serial no. / IMEI" htmlFor="serialOrImei" error={err("serialOrImei")} hint="Optional">
            <Input id="serialOrImei" name="serialOrImei" className="h-10" defaultValue={val("serialOrImei", defaults.serialOrImei)} {...invalid("serialOrImei")} />
          </Field>
          <Field label="Problem" htmlFor="problemDescription" error={err("problemDescription")} required className="sm:col-span-2">
            <Textarea
              id="problemDescription"
              name="problemDescription"
              rows={3}
              placeholder="What's wrong, in the customer's words"
              defaultValue={val("problemDescription", defaults.problemDescription)}
              {...invalid("problemDescription")}
            />
          </Field>
          <Field label="Accessories received" htmlFor="accessoriesReceived" error={err("accessoriesReceived")} hint="e.g. charger, case, SIM tray">
            <Input id="accessoriesReceived" name="accessoriesReceived" className="h-10" defaultValue={val("accessoriesReceived", defaults.accessoriesReceived)} {...invalid("accessoriesReceived")} />
          </Field>
          <Field label="Expected ready by" htmlFor="expectedReadyAt" error={err("expectedReadyAt")} hint="Shown to the customer">
            <Input id="expectedReadyAt" name="expectedReadyAt" type="date" className="h-10" defaultValue={val("expectedReadyAt", defaults.expectedReadyAt)} {...invalid("expectedReadyAt")} />
          </Field>
          {mode === "create" && (
            <Field label="Assign technician" htmlFor="technicianId" error={err("technicianId")} hint="You can also assign later">
              <NativeSelect
                key={`technicianId-${val("technicianId")}`}
                id="technicianId"
                name="technicianId"
                defaultValue={val("technicianId")}
                {...invalid("technicianId")}
              >
                <option value="">Unassigned</option>
                {technicians.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          )}
        </div>
      </section>

      {mode === "create" && (
        <p className="text-sm text-muted-foreground">
          Before-repair photos can be added from the job page once photo uploads are enabled (phase 6).
        </p>
      )}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
        <Button variant="outline" asChild>
          <Link href={cancelHref}>Cancel</Link>
        </Button>
        <Button type="submit" disabled={pending}>
          {pending && <Loader2 className="animate-spin" aria-hidden />}
          {mode === "create" ? "Create job card" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

/** Phone-first customer entry: an existing customer is recognised and prefilled. */
function CustomerSection({ state }: { state: ActionState }) {
  const [name, setName] = useState(() => fieldValue(state, "customerName"));
  const [email, setEmail] = useState(() => fieldValue(state, "customerEmail"));
  const [match, setMatch] = useState<{ jobCount: number } | null>(null);
  const [looking, startLookup] = useTransition();

  function lookup(phone: string) {
    if (phone.replace(/\D/g, "").length < 10) {
      setMatch(null);
      return;
    }
    startLookup(async () => {
      const found = await lookupCustomerAction(phone);
      setMatch(found ? { jobCount: found.jobCount } : null);
      if (found) {
        setName(found.name);
        setEmail(found.email ?? "");
      }
    });
  }

  const err = (n: string) => fieldError(state, n);

  return (
    <section className="rounded-xl border bg-card p-5 shadow-card sm:p-6">
      <h2 className="text-base font-semibold text-foreground">Customer</h2>
      <p className="mb-5 text-sm text-muted-foreground">Start with the phone number; returning customers are filled in.</p>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Mobile number" htmlFor="customerPhone" error={err("customerPhone")} required>
          <div className="relative">
            <Input
              id="customerPhone"
              name="customerPhone"
              type="tel"
              inputMode="numeric"
              autoComplete="off"
              placeholder="98765 43210"
              className="h-10"
              defaultValue={fieldValue(state, "customerPhone")}
              onBlur={(e) => lookup(e.target.value)}
              aria-invalid={!!err("customerPhone")}
              aria-describedby="customerPhone-msg"
            />
            {looking && <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-muted-foreground" aria-hidden />}
          </div>
        </Field>
        <div className="flex items-end">
          {match && (
            <p className="flex h-10 items-center gap-2 rounded-lg bg-success-soft px-3 text-sm font-medium text-success" role="status">
              <UserCheck className="size-4" aria-hidden />
              Returning customer · {match.jobCount} previous job{match.jobCount === 1 ? "" : "s"}
            </p>
          )}
        </div>
        <Field label="Name" htmlFor="customerName" error={err("customerName")} required>
          <Input
            id="customerName"
            name="customerName"
            className="h-10"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={!!err("customerName")}
            aria-describedby="customerName-msg"
          />
        </Field>
        <Field label="Email" htmlFor="customerEmail" error={err("customerEmail")} hint="Optional">
          <Input
            id="customerEmail"
            name="customerEmail"
            type="email"
            className="h-10"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-invalid={!!err("customerEmail")}
            aria-describedby="customerEmail-msg"
          />
        </Field>
      </div>
    </section>
  );
}
