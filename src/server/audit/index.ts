import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";
import { currentClientIp } from "@/server/security/rate-limit";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Appends one AuditLog row, with the caller's IP when it runs inside a
 * request. The audit log is append-only: there is no update or delete
 * helper, none may be added (CLAUDE.md), and a database trigger rejects both.
 */
export async function writeAudit(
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
  const ip = await currentClientIp();
  return db.auditLog.create({ data: { ...entry, ip: ip === "unknown" ? null : ip } });
}
