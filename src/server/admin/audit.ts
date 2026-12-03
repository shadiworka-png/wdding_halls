import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { assertAdmin, type AdminActor } from "./errors";

/** A-12: the append-only audit log, newest first, read-only. */
export const AUDIT_PAGE_SIZE = 50;
export const AUDIT_ENTITY_TYPES = ["Booking", "Hall", "User", "Dispute", "Setting"] as const;

export async function listAuditLog(
  actor: AdminActor,
  filter: { entityType?: string; action?: string; entityId?: string; page?: number },
) {
  assertAdmin(actor);
  const where: Prisma.AuditLogWhereInput = {};
  if (filter.entityType) where.entityType = filter.entityType;
  if (filter.action) where.action = filter.action;
  if (filter.entityId) where.entityId = filter.entityId;
  const page = Math.max(1, filter.page ?? 1);
  const [rows, total, actions] = await Promise.all([
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * AUDIT_PAGE_SIZE,
      take: AUDIT_PAGE_SIZE,
      include: { actor: { select: { name: true, role: true } } },
    }),
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      distinct: ["action"],
      select: { action: true },
      orderBy: { action: "asc" },
    }),
  ]);
  return {
    rows,
    total,
    page,
    pages: Math.max(1, Math.ceil(total / AUDIT_PAGE_SIZE)),
    actions: actions.map((a) => a.action),
  };
}
