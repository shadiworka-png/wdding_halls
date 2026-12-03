import "server-only";
import type { Prisma, Role } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { announcementSchema, type AnnouncementAudience } from "@/lib/validation/notifications";
import { writeAudit } from "@/server/audit";
import { assertAdmin, parseOrThrow, type AdminActor } from "@/server/admin/errors";
import { notify } from "./notify";

const AUDIENCE_ROLES: Record<AnnouncementAudience, Role[]> = {
  ALL: ["CUSTOMER", "HALL_MANAGER", "HALL_STAFF"],
  CUSTOMERS: ["CUSTOMER"],
  HALLS: ["HALL_MANAGER", "HALL_STAFF"],
};

const CHUNK = 500;

/**
 * A-11: the admin sends an announcement to all users or one group (active
 * accounts only; admins are not an audience). In-app always; email and SMS
 * only if the admin ticks them, and still only to users who allow that channel.
 * Audited with the audience, channels and how many users it reached.
 */
export async function sendAnnouncement(actor: AdminActor, input: unknown) {
  assertAdmin(actor);
  const data = parseOrThrow(announcementSchema, input);
  const users = await prisma.user.findMany({
    where: { status: "ACTIVE", role: { in: AUDIENCE_ROLES[data.audience] } },
    select: { id: true },
    orderBy: { createdAt: "asc" },
  });
  const ids = users.map((u) => u.id);
  return prisma.$transaction(
    async (tx) => {
      const log = await writeAudit(tx, {
        actorId: actor.id,
        action: "ANNOUNCEMENT_SENT",
        entityType: "Announcement",
        entityId: data.audience,
        after: {
          audience: data.audience,
          title: data.title,
          body: data.body,
          email: data.email,
          sms: data.sms,
          recipients: ids.length,
        } satisfies Prisma.InputJsonValue,
      });
      for (let i = 0; i < ids.length; i += CHUNK)
        await notify(tx, {
          userIds: ids.slice(i, i + CHUNK),
          type: "ANNOUNCEMENT",
          title: data.title,
          body: data.body,
          payload: { announcementId: log.id },
          channels: { email: data.email, sms: data.sms },
        });
      return { recipients: ids.length };
    },
    { timeout: 60_000 },
  );
}

/** The latest announcements, from the audit log (the record of what was sent). */
export async function listAnnouncements(actor: AdminActor, take = 20) {
  assertAdmin(actor);
  const rows = await prisma.auditLog.findMany({
    where: { action: "ANNOUNCEMENT_SENT" },
    orderBy: { createdAt: "desc" },
    take,
    include: { actor: { select: { name: true } } },
  });
  return rows.map((r) => {
    const a = (r.after ?? {}) as Record<string, unknown>;
    return {
      id: r.id,
      createdAt: r.createdAt,
      by: r.actor?.name ?? "",
      audience: a.audience as AnnouncementAudience,
      title: String(a.title ?? ""),
      body: String(a.body ?? ""),
      email: a.email === true,
      sms: a.sms === true,
      recipients: Number(a.recipients ?? 0),
    };
  });
}

/** Outbox health for the admin: pending / sent / failed in the last 7 days, and the latest failures. */
export async function deliveryStatus(actor: AdminActor, now = new Date()) {
  assertAdmin(actor);
  const since = new Date(now.getTime() - 7 * 86_400_000);
  const outbox = { channel: { not: "IN_APP" as const }, createdAt: { gte: since } };
  const [pending, sent, failed, latestFailures] = await Promise.all([
    prisma.notification.count({ where: { ...outbox, sentAt: null, failedAt: null } }),
    prisma.notification.count({ where: { ...outbox, sentAt: { not: null } } }),
    prisma.notification.count({ where: { ...outbox, failedAt: { not: null } } }),
    prisma.notification.findMany({
      where: { ...outbox, failedAt: { not: null } },
      orderBy: { failedAt: "desc" },
      take: 10,
      select: {
        id: true,
        channel: true,
        type: true,
        title: true,
        lastError: true,
        failedAt: true,
        attempts: true,
        user: { select: { name: true } },
      },
    }),
  ]);
  return { pending, sent, failed, latestFailures };
}
