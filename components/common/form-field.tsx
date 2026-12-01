import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

interface FieldProps {
  label: string;
  htmlFor: string;
  error?: string;
  hint?: string;
  required?: boolean;
  className?: string;
  children: React.ReactNode;
}

/** Label + control + hint/error. The control should set aria-describedby={`${htmlFor}-msg`}. */
export function Field({ label, htmlFor, error, hint, required, className, children }: FieldProps) {
  const message = error ?? hint;
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label htmlFor={htmlFor} className="text-sm font-medium text-secondary-foreground">
        {label}
        {required && (
          <span className="text-danger" aria-hidden>
            {" "}
            *
          </span>
        )}
      </Label>
      {children}
      {message && (
        <p id={`${htmlFor}-msg`} className={cn("text-sm", error ? "text-danger" : "text-muted-foreground")}>
          {message}
        </p>
      )}
    </div>
  );
}

/** Reads the first error for a field from an ActionState-like object. */
export function fieldError(state: { status: string; fieldErrors?: Record<string, string[] | undefined> }, name: string) {
  return state.status === "error" ? state.fieldErrors?.[name]?.[0] : undefined;
}

/** Restored value after a failed submit, else the provided default. */
export function fieldValue(
  state: { status: string; values?: Record<string, string> },
  name: string,
  fallback: string | null | undefined = "",
): string {
  return (state.status === "error" ? state.values?.[name] : undefined) ?? fallback ?? "";
}
