import { NextResponse } from "next/server";
import { getSettings } from "@/server/settings";
import { checkCronAuth } from "@/server/cron/auth";
import { runReminders } from "@/server/notifications/reminders";
import { dispatchPendingNotifications } from "@/server/notifications/dispatch";

/**
 * Scheduled job (S-04): queue the deadline, event and balance reminders that
 * are due, then send the email / SMS outbox (including retries of failed
 * sends). Call every 5–15 minutes with `Authorization: Bearer $CRON_SECRET`.
 */
export async function POST(request: Request) {
  const denied = checkCronAuth(request);
  if (denied) return denied;
  const reminders = await runReminders(await getSettings());
  const delivery = await dispatchPendingNotifications({ limit: 500 });
  return NextResponse.json({ ok: true, reminders, delivery });
}
