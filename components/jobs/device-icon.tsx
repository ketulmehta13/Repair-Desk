import { Laptop, Package, Refrigerator, Smartphone, Tablet, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { DeviceType } from "@/lib/generated/prisma/enums";

const ICONS: Record<DeviceType, LucideIcon> = {
  PHONE: Smartphone,
  LAPTOP: Laptop,
  TABLET: Tablet,
  APPLIANCE: Refrigerator,
  OTHER: Package,
};

export const DEVICE_LABELS: Record<DeviceType, string> = {
  PHONE: "Phone",
  LAPTOP: "Laptop",
  TABLET: "Tablet",
  APPLIANCE: "Appliance",
  OTHER: "Other",
};

/** Device-type icon in a soft primary circle (first column of the jobs table). */
export function DeviceIcon({ type, className }: { type: DeviceType; className?: string }) {
  const Icon = ICONS[type];
  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-light text-primary-light-foreground",
        className,
      )}
    >
      <Icon className="size-5" aria-hidden />
      <span className="sr-only">{DEVICE_LABELS[type]}</span>
    </span>
  );
}
