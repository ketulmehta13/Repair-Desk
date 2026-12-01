import Link from "next/link";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface PaginationProps {
  page: number;
  pageCount: number;
  /** Current search params; `page` is replaced per link so filters are preserved. */
  searchParams: Record<string, string | undefined>;
  basePath: string;
}

function hrefFor(basePath: string, params: Record<string, string | undefined>, page: number) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v && k !== "page") sp.set(k, v);
  if (page > 1) sp.set("page", String(page));
  const qs = sp.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

/** 1 … 4 5 6 … 10 — always shows first/last and a window around the current page. */
export function pageWindow(page: number, pageCount: number): (number | "gap")[] {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1);
  const pages = new Set([1, 2, pageCount - 1, pageCount, page - 1, page, page + 1]);
  const sorted = [...pages].filter((p) => p >= 1 && p <= pageCount).sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  sorted.forEach((p, i) => {
    if (i > 0 && p - sorted[i - 1]! > 1) out.push("gap");
    out.push(p);
  });
  return out;
}

export function Pagination({ page, pageCount, searchParams, basePath }: PaginationProps) {
  if (pageCount <= 1) return null;
  const prevDisabled = page <= 1;
  const nextDisabled = page >= pageCount;

  const edgeButton = "inline-flex h-9 items-center gap-2 rounded-lg border border-input bg-card px-3 text-sm font-medium text-secondary-foreground shadow-card hover:bg-accent";

  return (
    <nav aria-label="Pagination" className="flex items-center justify-between gap-3 border-t px-4 py-3 sm:px-6">
      {prevDisabled ? (
        <span aria-disabled className={cn(edgeButton, "pointer-events-none opacity-50")}>
          <ArrowLeft className="size-4" aria-hidden /> <span className="hidden sm:inline">Previous</span>
        </span>
      ) : (
        <Link href={hrefFor(basePath, searchParams, page - 1)} className={edgeButton}>
          <ArrowLeft className="size-4" aria-hidden /> <span className="hidden sm:inline">Previous</span>
        </Link>
      )}

      <ol className="hidden items-center gap-0.5 sm:flex">
        {pageWindow(page, pageCount).map((p, i) =>
          p === "gap" ? (
            <li key={`gap-${i}`} className="px-2 text-muted-foreground">
              …
            </li>
          ) : (
            <li key={p}>
              <Link
                href={hrefFor(basePath, searchParams, p)}
                aria-current={p === page ? "page" : undefined}
                className={cn(
                  "flex size-10 items-center justify-center rounded-lg text-sm font-medium text-muted-foreground hover:bg-accent",
                  p === page && "bg-primary-light text-primary-light-foreground hover:bg-primary-light",
                )}
              >
                {p}
              </Link>
            </li>
          ),
        )}
      </ol>
      <p className="text-sm text-muted-foreground sm:hidden">
        Page {page} of {pageCount}
      </p>

      {nextDisabled ? (
        <span aria-disabled className={cn(edgeButton, "pointer-events-none opacity-50")}>
          <span className="hidden sm:inline">Next</span> <ArrowRight className="size-4" aria-hidden />
        </span>
      ) : (
        <Link href={hrefFor(basePath, searchParams, page + 1)} className={edgeButton}>
          <span className="hidden sm:inline">Next</span> <ArrowRight className="size-4" aria-hidden />
        </Link>
      )}
    </nav>
  );
}
