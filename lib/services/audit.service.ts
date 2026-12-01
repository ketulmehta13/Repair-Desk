import "server-only";
import { z } from "zod";
import { db } from "@/lib/db";
import type { Prisma } from "@/lib/generated/prisma/client";

export const AUDIT_PAGE_SIZE = 25;

export const auditParamsSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  entity: z.enum(["Job", "User", "Customer"]).optional().catch(undefined),
  page: z.coerce.number().int().min(1).max(10_000).catch(1),
});

export async function listAuditLogs(params: z.infer<typeof auditParamsSchema>) {
  const where: Prisma.AuditLogWhereInput = {
    ...(params.entity && { entity: params.entity }),
    ...(params.q && {
      OR: [
        { action: { contains: params.q, mode: "insensitive" } },
        { entityId: params.q },
        { actor: { name: { contains: params.q, mode: "insensitive" } } },
        // jobNumber / names are stored in metadata for readability
        { metadata: { path: ["jobNumber"], string_contains: params.q.toUpperCase() } },
      ],
    }),
  };

  const [total, rows] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * AUDIT_PAGE_SIZE,
      take: AUDIT_PAGE_SIZE,
      include: { actor: { select: { name: true, role: true } } },
    }),
  ]);
  return { rows, total, page: params.page, pageCount: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)) };
}
