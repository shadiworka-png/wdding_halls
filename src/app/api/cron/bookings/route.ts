import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getSettings } from "@/server/settings";
import { runBookingTimeouts } from "@/server/bookings/service";

/**
 * Scheduled job (S-01, S-02, S-03): expire unpaid requests, auto-reject
 * unconfirmed ones with a full refund, complete past events. Call every few
 * minutes with `Authorization: Bearer $CRON_SECRET`.
 */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 503 });
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  if (given.length !== expected.length || !timingSafeEqual(given, expected))
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const result = await runBookingTimeouts(await getSettings());
  return NextResponse.json({ ok: true, ...result });
}
