import "server-only";
import { logger } from "@/server/observability/logger";
import { after } from "next/server";
import type { Prisma, PrismaClient } from "@prisma/client";
import { deliveryChannels } from "@/lib/notifications/channels";
import { dispatchPendingNotifications } from "./dispatch";

type Db = PrismaClient | Prisma.TransactionClient;

export type NotifyInput = {
  userIds: string[];
  type: string;
  title: string;
  body: string;
  payload?: Prisma.InputJsonValue;
  /** Reminders: a user who already has this key is skipped (sent once only). */
  dedupeKey?: string;
  /** Narrow the outbox channels (announcements). In-app is always written. */
  channels?: { email?: boolean; sms?: boolean };
};

const BATCH = 1000;

/**
 * The single entry point for notifications (SPEC §5.3). Call it inside the
 * same DB transaction as the event it reports, so a rolled-back action never
 * notifies anyone. For each user it writes:
 *  - one IN_APP row (the bell), always;
 *  - one EMAIL and/or SMS outbox row, per the user's preferences, the event
 *    type and the contact details on the account.
 * Outbox rows are sent after the request finishes (and by the cron job, with
 * retries) by dispatchPendingNotifications().
 * @returns how many users were notified (after de-duplication).
 */
export async function notify(db: Db, input: NotifyInput): Promise<number> {
  let userIds = [...new Set(input.userIds)];
  if (userIds.length === 0) return 0;
  if (input.dedupeKey) {
    const seen = await db.notification.findMany({
      where: { userId: { in: userIds }, channel: "IN_APP", dedupeKey: input.dedupeKey },
      select: { userId: true },
    });
    const done = new Set(seen.map((s) => s.userId));
    userIds = userIds.filter((id) => !done.has(id));
    if (userIds.length === 0) return 0;
  }

  const users = await db.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, email: true, phone: true, notificationPrefs: true },
  });
  const now = new Date();
  const base = {
    type: input.type,
    title: input.title,
    body: input.body,
    payload: input.payload ?? {},
    dedupeKey: input.dedupeKey ?? null,
  };
  const rows: Prisma.NotificationCreateManyInput[] = [];
  for (const user of users) {
    rows.push({ ...base, userId: user.id, channel: "IN_APP", sentAt: now });
    for (const channel of deliveryChannels(input.type, user, input.channels))
      rows.push({ ...base, userId: user.id, channel, nextAttemptAt: now });
  }
  for (let i = 0; i < rows.length; i += BATCH)
    await db.notification.createMany({
      data: rows.slice(i, i + BATCH),
      skipDuplicates: !!input.dedupeKey,
    });
  if (rows.some((r) => r.channel !== "IN_APP")) scheduleDispatch();
  return users.length;
}

/**
 * Sends the outbox once the current request has finished (so the caller's
 * transaction has committed). Outside a request (scripts, tests, the cron
 * route's own loop) this is a no-op: the scheduled job delivers instead.
 */
function scheduleDispatch() {
  if (process.env.NOTIFICATIONS_DISPATCH_AFTER_REQUEST === "false") return;
  try {
    after(async () => {
      try {
        await dispatchPendingNotifications();
      } catch (e) {
        logger.error("notifications dispatch after request failed", { error: e });
      }
    });
  } catch {
    // Not inside a request scope.
  }
}

export async function activeAdminIds(db: Db): Promise<string[]> {
  const admins = await db.user.findMany({
    where: { role: "ADMIN", status: "ACTIVE" },
    select: { id: true },
  });
  return admins.map((a) => a.id);
}

/**
 * Staff of one hall (H-14). They get the hall's operational booking events
 * (new request, expiry, cancellation, event reminder) but never money ones.
 */
export async function hallStaffIds(db: Db, hallId: string): Promise<string[]> {
  const staff = await db.hallStaff.findMany({
    where: { hallId, user: { status: "ACTIVE" } },
    select: { userId: true },
  });
  return staff.map((s) => s.userId);
}
