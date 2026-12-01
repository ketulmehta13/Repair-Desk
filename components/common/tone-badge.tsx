import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const toneBadgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap",
  {
    variants: {
      tone: {
        neutral: "bg-neutral-soft text-neutral",
        warning: "bg-warning-soft text-warning",
        info: "bg-info-soft text-info",
        ready: "bg-ready-soft text-ready",
        success: "bg-success-soft text-success",
        danger: "bg-danger-soft text-danger",
        primary: "bg-primary-light text-primary-light-foreground",
      },
    },
    defaultVariants: { tone: "neutral" },
  },
);

export type Tone = NonNullable<VariantProps<typeof toneBadgeVariants>["tone"]>;

interface ToneBadgeProps extends React.ComponentProps<"span">, VariantProps<typeof toneBadgeVariants> {
  /** Show the small leading dot (status badges). */
  dot?: boolean;
}

export function ToneBadge({ tone, dot = false, className, children, ...props }: ToneBadgeProps) {
  return (
    <span className={cn(toneBadgeVariants({ tone }), className)} {...props}>
      {dot && <span aria-hidden className="size-1.5 rounded-full bg-current" />}
      {children}
    </span>
  );
}
