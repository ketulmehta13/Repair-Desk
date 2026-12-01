import type { Metadata } from "next";
import Link from "next/link";
import { SearchX, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "@/components/common/empty-state";
import { Pagination } from "@/components/common/pagination";
import { SearchInput } from "@/components/common/search-input";
import { UserAvatar } from "@/components/common/user-avatar";
import { PageHeader } from "@/components/layout/page-header";
import { formatDate, formatPaise, formatPhone } from "@/lib/format";
import { customerListParamsSchema, listCustomers } from "@/lib/services/customer.service";

export const metadata: Metadata = { title: "Customers" };

export default async function CustomersPage({ searchParams }: PageProps<"/admin/customers">) {
  const raw = await searchParams;
  const params = customerListParamsSchema.parse({ q: typeof raw.q === "string" ? raw.q : undefined, page: raw.page });
  const { rows, total, page, pageCount } = await listCustomers(params);

  return (
    <div className="space-y-6">
      <PageHeader title="Customers" description="Everyone who has brought a device in, with their history." />

      <div className="flex justify-end">
        <SearchInput placeholder="Search name or phone" />
      </div>

      <section className="overflow-hidden rounded-xl border bg-card shadow-card">
        <div className="flex items-center gap-2 border-b px-6 py-4">
          <h2 className="text-lg font-semibold text-foreground">All customers</h2>
          <span className="rounded-full bg-primary-light px-2 py-0.5 text-xs font-medium text-primary-light-foreground">{total}</span>
        </div>

        {rows.length === 0 ? (
          params.q ? (
            <EmptyState
              icon={SearchX}
              title="No customers match your search"
              description={`Nothing found for "${params.q}".`}
              action={
                <Button variant="outline" asChild>
                  <Link href="/admin/customers">Clear search</Link>
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Users}
              title="No customers yet"
              description="Customers are added automatically when you create their first job."
              action={
                <Button asChild>
                  <Link href="/admin/jobs/new">New job</Link>
                </Button>
              }
            />
          )
        ) : (
          <>
            <Table>
              <TableHeader>
                <TableRow className="bg-accent hover:bg-accent">
                  <TableHead className="pl-6 text-xs font-medium text-muted-foreground">Customer</TableHead>
                  <TableHead className="text-xs font-medium text-muted-foreground">Phone</TableHead>
                  <TableHead className="text-right text-xs font-medium text-muted-foreground">Jobs</TableHead>
                  <TableHead className="text-right text-xs font-medium text-muted-foreground">Total spent</TableHead>
                  <TableHead className="pr-6 text-xs font-medium text-muted-foreground">Last visit</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell className="py-4 pl-6">
                      <Link href={`/admin/customers/${c.id}`} className="group flex items-center gap-3">
                        <UserAvatar name={c.name} className="size-10" />
                        <div className="min-w-0">
                          <p className="font-medium text-foreground group-hover:text-primary">{c.name}</p>
                          <p className="truncate text-muted-foreground">{c.email ?? "No email"}</p>
                        </div>
                      </Link>
                    </TableCell>
                    <TableCell className="text-secondary-foreground tabular-nums">{formatPhone(c.phone)}</TableCell>
                    <TableCell className="text-right tabular-nums">{c.jobCount}</TableCell>
                    <TableCell className="text-right font-medium tabular-nums">{formatPaise(c.totalSpentPaise)}</TableCell>
                    <TableCell className="pr-6 text-muted-foreground">{c.lastJobAt ? formatDate(c.lastJobAt) : "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            <Pagination
              page={page}
              pageCount={pageCount}
              searchParams={{ q: params.q, page: page > 1 ? String(page) : undefined }}
              basePath="/admin/customers"
            />
          </>
        )}
      </section>
    </div>
  );
}
