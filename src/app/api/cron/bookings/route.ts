import { NextResponse } from "next/server";
import { getSettings } from "@/server/settings";
import { runBookingTimeouts } from "@/server/bookings/service";
import { checkCronAuth } from "@/server/cron/auth";

/**
 * Scheduled job (S-01, S-02, S-03): expire unpaid requests, auto-reject
 * unconfirmed ones with a full refund, complete past events. Call every few
 * minutes with `Authorization: Bearer $CRON_SECRET`.
 */
export async function POST(request: Request) {
  const denied = checkCronAuth(request);
  if (denied) return denied;
  const result = await runBookingTimeouts(await getSettings());
  return NextResponse.json({ ok: true, ...result });
}
