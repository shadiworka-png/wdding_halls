import type { Prisma, PrismaClient } from "@prisma/client";

/**
 * Test cleanup only. AuditLog is append-only in the database (a trigger
 * rejects UPDATE / DELETE), so tests remove their own rows with triggers
 * switched off for one transaction. This needs a superuser, which the test
 * database has and the production app role must not.
 */
export async function purgeTestAuditRows(prisma: PrismaClient, where: Prisma.AuditLogWhereInput) {
  await prisma.$transaction(async (tx) => {
    await tx.$executeRawUnsafe("SET LOCAL session_replication_role = replica");
    await tx.auditLog.deleteMany({ where });
  });
}
