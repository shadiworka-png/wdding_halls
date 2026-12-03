import { getSettings } from "@/server/settings";
import { runCronJob } from "@/server/cron/run";
import { runReminders } from "@/server/notifications/reminders";
import { dispatchPendingNotifications } from "@/server/notifications/dispatch";
import { pruneRateLimits } from "@/server/security/rate-limit";

/**
 * Scheduled job (S-04): queue the deadline, event and balance reminders that
 * are due, then send the email / SMS outbox (including retries of failed
 * sends). Call every 5–15 minutes with `Authorization: Bearer $CRON_SECRET`
 * (GET or POST). Also clears expired rate-limit counters.
 */
export const dynamic = "force-dynamic";

async function handler(request: Request) {
  return runCronJob(request, "notifications", async () => {
    const reminders = await runReminders(await getSettings());
    const delivery = await dispatchPendingNotifications({ limit: 500 });
    const rateLimitsPruned = await pruneRateLimits();
    return { reminders, delivery, rateLimitsPruned };
  });
}

export { handler as GET, handler as POST };
