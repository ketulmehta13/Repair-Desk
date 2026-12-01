"use client";

import { useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Field } from "@/components/common/form-field";

interface JobsFiltersProps {
  technicians: { id: string; name: string }[];
  current: { tab?: string; q?: string; tech?: string; from?: string; to?: string };
  activeCount: number;
}

/** "More filters" side sheet. A plain GET form, so filters live in the URL and survive refresh/sharing. */
export function JobsFilters({ technicians, current, activeCount }: JobsFiltersProps) {
  const [open, setOpen] = useState(false);

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" className="h-10">
          <SlidersHorizontal aria-hidden /> More filters
          {activeCount > 0 && (
            <span className="rounded-full bg-primary-light px-1.5 text-xs text-primary-light-foreground">{activeCount}</span>
          )}
        </Button>
      </SheetTrigger>
      <SheetContent className="w-full sm:max-w-sm">
        <form action="/admin/jobs" method="get" className="flex h-full flex-col" onSubmit={() => setOpen(false)}>
          <SheetHeader>
            <SheetTitle>Filter jobs</SheetTitle>
            <SheetDescription>Combine with the status tabs and search.</SheetDescription>
          </SheetHeader>
          {current.tab && <input type="hidden" name="tab" value={current.tab} />}
          {current.q && <input type="hidden" name="q" value={current.q} />}
          <div className="flex-1 space-y-5 px-4">
            <Field label="Technician" htmlFor="f-tech">
              <NativeSelect id="f-tech" name="tech" defaultValue={current.tech ?? ""}>
                <option value="">Any technician</option>
                <option value="unassigned">Unassigned</option>
                {technicians.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field label="Received from" htmlFor="f-from">
              <Input id="f-from" name="from" type="date" className="h-10" defaultValue={current.from} />
            </Field>
            <Field label="Received to" htmlFor="f-to">
              <Input id="f-to" name="to" type="date" className="h-10" defaultValue={current.to} />
            </Field>
          </div>
          <SheetFooter className="flex-row gap-3">
            <Button variant="outline" className="flex-1" asChild>
              <a href={current.tab ? `/admin/jobs?tab=${current.tab}` : "/admin/jobs"} onClick={() => setOpen(false)}>
                Clear all
              </a>
            </Button>
            <Button type="submit" className="flex-1">
              Apply
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
