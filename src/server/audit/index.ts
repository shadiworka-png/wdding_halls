import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Appends one AuditLog row. The audit log is append-only: there is no update
 * or delete helper, and none may be added (CLAUDE.md).
 */
export function writeAudit(
  db: Db,
  entry: {
    actorId: string | null;
    action: string;
    entityType: string;
    entityId: string;
    before?: Prisma.InputJsonValue;
    after?: Prisma.InputJsonValue;
  },
) {
  return db.auditLog.create({ data: entry });
}
