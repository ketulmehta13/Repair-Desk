import "server-only";
import { z } from "zod";
import type { CurrentUser } from "@/lib/authz";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { Prisma } from "@/lib/generated/prisma/client";
import { customerSchema } from "@/lib/validations/people";
import { parseOrThrow } from "@/lib/validations/parse";

export const CUSTOMERS_PAGE_SIZE = 10;

export const customerListParamsSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});

export interface CustomerListRow {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  jobCount: number;
  totalSpentPaise: number;
  lastJobAt: Date | null;
}

function searchSql(q: string | undefined) {
  if (!q) return Prisma.empty;
  const like = `%${q}%`;
  const digits = q.replace(/\D/g, "");
  return digits.length >= 3
    ? Prisma.sql`WHERE c."name" ILIKE ${like} OR c."phone" LIKE ${`%${digits}%`}`
    : Prisma.sql`WHERE c."name" ILIKE ${like}`;
}

/** Customers with lifetime job count and total paid, most recently active first. */
export async function listCustomers(params: z.infer<typeof customerListParamsSchema>) {
  const where = searchSql(params.q);
  const offset = (params.page - 1) * CUSTOMERS_PAGE_SIZE;

  // One aggregate query instead of N+1: count jobs and sum PAID payments per customer.
  // All values are bound parameters (Prisma.sql), never string-concatenated.
  const [rows, totalRows] = await Promise.all([
    db.$queryRaw<
      { id: string; name: string; phone: string; email: string | null; jobCount: number; totalSpentPaise: bigint; lastJobAt: Date | null }[]
    >(Prisma.sql`
      SELECT c."id", c."name", c."phone", c."email",
             COUNT(DISTINCT j."id")::int AS "jobCount",
             COALESCE(SUM(p."amountPaise") FILTER (WHERE p."status" = 'PAID'), 0)::bigint AS "totalSpentPaise",
             MAX(j."createdAt") AS "lastJobAt"
      FROM customers c
      LEFT JOIN jobs j ON j."customerId" = c."id"
      LEFT JOIN payments p ON p."jobId" = j."id"
      ${where}
      GROUP BY c."id"
      ORDER BY MAX(j."createdAt") DESC NULLS LAST, c."name" ASC
      LIMIT ${CUSTOMERS_PAGE_SIZE} OFFSET ${offset}
    `),
    db.$queryRaw<{ count: number }[]>(Prisma.sql`SELECT COUNT(*)::int AS "count" FROM customers c ${where}`),
  ]);

  const total = totalRows[0]?.count ?? 0;
  return {
    rows: rows.map((r): CustomerListRow => ({ ...r, totalSpentPaise: Number(r.totalSpentPaise) })),
    total,
    page: params.page,
    pageCount: Math.max(1, Math.ceil(total / CUSTOMERS_PAGE_SIZE)),
  };
}

export async function getCustomerDetail(customerId: string) {
  const customer = await db.customer.findUnique({
    where: { id: customerId },
    include: {
      jobs: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          jobNumber: true,
          deviceType: true,
          brand: true,
          model: true,
          status: true,
          createdAt: true,
          technician: { select: { id: true, name: true, avatarUrl: true } },
          payments: { where: { status: "PAID" }, select: { amountPaise: true } },
        },
      },
    },
  });
  if (!customer) return null;
  const totalSpentPaise = customer.jobs.flatMap((j) => j.payments).reduce((s, p) => s + p.amountPaise, 0);
  return { ...customer, totalSpentPaise };
}

/** Used by the New Job form to prefill an existing customer from their phone number. */
export async function findCustomerByPhone(phone: string) {
  return db.customer.findUnique({
    where: { phone },
    select: { id: true, name: true, email: true, _count: { select: { jobs: true } } },
  });
}

export async function updateCustomer(customerId: string, raw: unknown, actor: CurrentUser) {
  const input = parseOrThrow(customerSchema, raw);
  const existing = await db.customer.findUnique({ where: { id: customerId }, select: { id: true } });
  if (!existing) throw new AppError("NOT_FOUND", "Customer not found.");

  try {
    await db.$transaction([
      db.customer.update({ where: { id: customerId }, data: { name: input.name, phone: input.phone, email: input.email ?? null } }),
      db.auditLog.create({
        data: { actorId: actor.id, action: "customer.updated", entity: "Customer", entityId: customerId, metadata: { name: input.name } },
      }),
    ]);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AppError("VALIDATION", "Another customer already uses this phone number.", {
        fieldErrors: { phone: ["Another customer already uses this phone number"] },
      });
    }
    throw error;
  }
}
