import { getSettings } from "@/server/settings";
import { runBookingTimeouts } from "@/server/bookings/service";
import { runCronJob } from "@/server/cron/run";

/**
 * Scheduled job (S-01, S-02, S-03): expire unpaid requests, auto-reject
 * unconfirmed ones with a full refund, complete past events. Call every few
 * minutes with `Authorization: Bearer $CRON_SECRET`. GET is accepted too,
 * because some schedulers (Vercel Cron) can only send GET.
 */
export const dynamic = "force-dynamic";

async function handler(request: Request) {
  return runCronJob(request, "bookings", async () => ({
    ...(await runBookingTimeouts(await getSettings())),
  }));
}

export { handler as GET, handler as POST };
