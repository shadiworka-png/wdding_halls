import "server-only";
import { logger } from "@/server/observability/logger";
import { prisma } from "@/lib/prisma";
import { nextRetryAt } from "@/lib/notifications/channels";
import { renderEmail, renderSms } from "@/lib/notifications/render";
import { getEmailProvider } from "@/server/providers/email";
import { getSmsProvider } from "@/server/providers/sms";

/** Base URL for links in emails and SMS. */
export function appUrl(): string {
  return process.env.APP_URL || process.env.AUTH_URL || "http://localhost:3000";
}

const LOCK_MINUTES = 5;

export type DispatchResult = { sent: number; retrying: number; failed: number };

/**
 * Sends EMAIL / SMS outbox rows that are due. Safe to run from many places at
 * once: each run claims its rows with FOR UPDATE SKIP LOCKED and a short lease
 * (`lockedUntil`), so a row is never sent twice by concurrent runs. A failed
 * send is retried with back-off (1, 5, 15, 60 minutes), then marked failed.
 */
export async function dispatchPendingNotifications(
  opts: { limit?: number; now?: Date } = {},
): Promise<DispatchResult> {
  const now = opts.now ?? new Date();
  const limit = opts.limit ?? 100;
  const lease = new Date(now.getTime() + LOCK_MINUTES * 60_000);
  const claimed = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE "Notification" SET "lockedUntil" = ${lease}
    WHERE "id" IN (
      SELECT "id" FROM "Notification"
      WHERE "channel" <> 'IN_APP' AND "sentAt" IS NULL AND "failedAt" IS NULL
        AND "nextAttemptAt" <= ${now}
        AND ("lockedUntil" IS NULL OR "lockedUntil" < ${now})
      ORDER BY "createdAt"
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING "id"`;
  const result: DispatchResult = { sent: 0, retrying: 0, failed: 0 };
  if (claimed.length === 0) return result;

  const rows = await prisma.notification.findMany({
    where: { id: { in: claimed.map((c) => c.id) } },
    include: { user: { select: { email: true, phone: true } } },
    orderBy: { createdAt: "asc" },
  });
  const base = appUrl();

  for (const row of rows) {
    const payload = (row.payload ?? {}) as { href?: unknown };
    const content = {
      title: row.title,
      body: row.body,
      href: typeof payload.href === "string" ? payload.href : null,
      appUrl: base,
    };
    const attempts = row.attempts + 1;
    try {
      if (row.channel === "EMAIL") {
        if (!row.user.email) throw new NoAddressError();
        await getEmailProvider().send({ to: row.user.email, ...renderEmail(content) });
      } else {
        if (!row.user.phone) throw new NoAddressError();
        await getSmsProvider().send(row.user.phone, renderSms(content));
      }
      await prisma.notification.update({
        where: { id: row.id },
        data: { sentAt: new Date(), attempts, lockedUntil: null, lastError: null },
      });
      result.sent++;
    } catch (e) {
      const retryAt = e instanceof NoAddressError ? null : nextRetryAt(attempts, now);
      const message = e instanceof Error ? e.message : String(e);
      await prisma.notification.update({
        where: { id: row.id },
        data: {
          attempts,
          lockedUntil: null,
          lastError: message.slice(0, 500),
          ...(retryAt ? { nextAttemptAt: retryAt } : { failedAt: now }),
        },
      });
      if (retryAt) result.retrying++;
      else result.failed++;
      logger.warn("notification send failed", {
        channel: row.channel,
        notificationId: row.id,
        attempt: attempts,
        willRetry: Boolean(retryAt),
        reason: message,
      });
    }
  }
  return result;
}

/** The account no longer has the email or phone the row was queued for. */
class NoAddressError extends Error {
  constructor() {
    super("no address on the account");
    this.name = "NoAddressError";
  }
}
