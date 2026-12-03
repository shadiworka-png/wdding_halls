import "server-only";
import type { Prisma, Role, UserStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fmt, t } from "@/lib/i18n";
import { userStatusSchema } from "@/lib/validation/admin";
import { writeAudit } from "@/server/audit";
import { notify } from "@/server/notifications/notify";
import { AdminError, assertAdmin, parseOrThrow, type AdminActor } from "./errors";

/**
 * A-02: user accounts. The admin can suspend and reactivate customers, hall
 * managers and staff (never another admin, never themselves). A suspended
 * user is refused on every request at once (the session re-reads the user
 * from the database). Their bookings and halls are left as they are; the
 * admin suspends or hides halls separately.
 */
export const USER_PAGE_SIZE = 50;

export async function listUsers(
  actor: AdminActor,
  filter: { q?: string; role?: Role; status?: UserStatus; page?: number },
) {
  assertAdmin(actor);
  const where: Prisma.UserWhereInput = {};
  if (filter.role) where.role = filter.role;
  if (filter.status) where.status = filter.status;
  const q = filter.q?.trim();
  if (q)
    where.OR = [
      { name: { contains: q, mode: "insensitive" } },
      { email: { contains: q, mode: "insensitive" } },
      { phone: { contains: q.replace(/\s/g, "") } },
    ];
  const page = Math.max(1, filter.page ?? 1);
  const [users, total] = await Promise.all([
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * USER_PAGE_SIZE,
      take: USER_PAGE_SIZE,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        status: true,
        createdAt: true,
        _count: { select: { bookings: true, managedHalls: true } },
      },
    }),
    prisma.user.count({ where }),
  ]);
  return { users, total, page, pages: Math.max(1, Math.ceil(total / USER_PAGE_SIZE)) };
}

export async function setUserStatus(actor: AdminActor, input: unknown) {
  assertAdmin(actor);
  const { userId, status, note } = parseOrThrow(userStatusSchema, input);
  if (status === "SUSPENDED" && note.length < 5)
    throw new AdminError("validation", { note: "noteRequired" });
  if (userId === actor.id) throw new AdminError("cannotSuspendSelf");
  return prisma.$transaction(async (tx) => {
    const user = await tx.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, status: true },
    });
    if (!user) throw new AdminError("notFound");
    if (user.role === "ADMIN") throw new AdminError("cannotSuspendAdmin");
    // A closed account has no personal data left and cannot be reopened.
    if (user.status === "DELETED") throw new AdminError("accountDeleted");
    if (user.status === status) return;
    await tx.user.update({ where: { id: user.id }, data: { status } });
    await writeAudit(tx, {
      actorId: actor.id,
      action: status === "SUSPENDED" ? "USER_SUSPENDED" : "USER_REACTIVATED",
      entityType: "User",
      entityId: user.id,
      before: { status: user.status },
      after: { status, ...(note ? { note } : {}) },
    });
    await notify(tx, {
      userIds: [user.id],
      type: status === "SUSPENDED" ? "ACCOUNT_SUSPENDED" : "ACCOUNT_REACTIVATED",
      title:
        status === "SUSPENDED"
          ? t.notifications.accountSuspendedTitle
          : t.notifications.accountReactivatedTitle,
      body:
        status === "SUSPENDED"
          ? fmt(t.notifications.accountSuspendedBody, { note })
          : t.notifications.accountReactivatedBody,
    });
  });
}
