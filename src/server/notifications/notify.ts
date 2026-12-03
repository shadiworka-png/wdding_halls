import "server-only";
import type { Prisma, PrismaClient } from "@prisma/client";

type Db = PrismaClient | Prisma.TransactionClient;

export type NotifyInput = {
  userIds: string[];
  type: string;
  title: string;
  body: string;
  payload?: Prisma.InputJsonValue;
};

/**
 * Records in-app notifications. Delivery by email / SMS and user channel
 * preferences arrive in Phase 7; callers already use this single entry point.
 */
export async function notify(db: Db, input: NotifyInput): Promise<number> {
  const userIds = [...new Set(input.userIds)];
  if (userIds.length === 0) return 0;
  const { count } = await db.notification.createMany({
    data: userIds.map((userId) => ({
      userId,
      type: input.type,
      channel: "IN_APP" as const,
      title: input.title,
      body: input.body,
      payload: input.payload ?? {},
    })),
  });
  return count;
}

export async function activeAdminIds(db: Db): Promise<string[]> {
  const admins = await db.user.findMany({
    where: { role: "ADMIN", status: "ACTIVE" },
    select: { id: true },
  });
  return admins.map((a) => a.id);
}
