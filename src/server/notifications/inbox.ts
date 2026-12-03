import "server-only";
import { prisma } from "@/lib/prisma";
import { safeHref } from "@/lib/notifications/channels";
import { notificationPrefsSchema } from "@/lib/validation/notifications";

/**
 * The bell (in-app notifications) and channel preferences of the signed-in
 * user. Every function takes the user's own id from the session: a user can
 * only ever read or change their own notifications.
 */
export const INBOX_PAGE_SIZE = 20;

export function unreadCount(userId: string) {
  return prisma.notification.count({ where: { userId, channel: "IN_APP", readAt: null } });
}

export async function listInbox(userId: string, page = 1, onlyUnread = false) {
  const where = {
    userId,
    channel: "IN_APP" as const,
    ...(onlyUnread ? { readAt: null } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (Math.max(1, page) - 1) * INBOX_PAGE_SIZE,
      take: INBOX_PAGE_SIZE,
      select: {
        id: true,
        type: true,
        title: true,
        body: true,
        payload: true,
        readAt: true,
        createdAt: true,
      },
    }),
    prisma.notification.count({ where }),
  ]);
  return {
    items: items.map((n) => ({ ...n, href: hrefOf(n.payload) })),
    total,
    pages: Math.max(1, Math.ceil(total / INBOX_PAGE_SIZE)),
  };
}

function hrefOf(payload: unknown): string | null {
  return safeHref((payload as { href?: unknown } | null)?.href);
}

/** Marks one of the user's notifications read; returns where it points (a local path) if anywhere. */
export async function openNotification(userId: string, id: string): Promise<string | null> {
  const n = await prisma.notification.findFirst({
    where: { id, userId, channel: "IN_APP" },
    select: { id: true, readAt: true, payload: true },
  });
  if (!n) return null;
  if (!n.readAt)
    await prisma.notification.update({ where: { id: n.id }, data: { readAt: new Date() } });
  return hrefOf(n.payload);
}

export async function markAllRead(userId: string) {
  const { count } = await prisma.notification.updateMany({
    where: { userId, channel: "IN_APP", readAt: null },
    data: { readAt: new Date() },
  });
  return count;
}

/** C-16. Returns the Zod error, if any, for the caller to map onto the form. */
export async function updatePreferences(userId: string, input: unknown) {
  const parsed = notificationPrefsSchema.safeParse(input);
  if (!parsed.success) return parsed.error;
  await prisma.user.update({
    where: { id: userId },
    data: { notificationPrefs: { email: parsed.data.email, sms: parsed.data.sms } },
  });
  return null;
}
