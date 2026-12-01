import Link from "next/link";
import { X } from "lucide-react";

interface FilterChipProps {
  label: string;
  value: string;
  /** URL with this filter removed. */
  removeHref: string;
}

/** Removable active-filter chip, e.g. "Technician: Arjun ×". */
export function FilterChip({ label, value, removeHref }: FilterChipProps) {
  return (
    <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-primary/20 bg-primary-light pr-1 pl-2.5 text-sm text-primary-light-foreground">
      <span className="text-primary-light-foreground/80">{label}:</span>
      <span className="font-medium">{value}</span>
      <Link
        href={removeHref}
        scroll={false}
        aria-label={`Remove filter ${label}: ${value}`}
        className="flex size-6 items-center justify-center rounded-md hover:bg-primary/10"
      >
        <X className="size-3.5" aria-hidden />
      </Link>
    </span>
  );
}
