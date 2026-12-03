import { NextResponse } from "next/server";
import { getSettings } from "@/server/settings";
import { getPaymentProvider, InvalidWebhookError } from "@/server/providers/payment";
import { BookingError, completeDepositPayment } from "@/server/bookings/service";

/**
 * Payment gateway webhook. The provider verifies the signature; the result
 * goes through the same idempotent service call as the mock checkout.
 */
export async function POST(request: Request) {
  let event;
  try {
    event = await getPaymentProvider().verifyWebhook(request);
  } catch (e) {
    if (e instanceof InvalidWebhookError)
      return NextResponse.json({ error: "invalid signature" }, { status: 401 });
    throw e;
  }
  try {
    const result = await completeDepositPayment(event.paymentId, event.status, await getSettings());
    return NextResponse.json({ ok: true, outcome: result.outcome });
  } catch (e) {
    if (e instanceof BookingError && e.code === "notFound")
      return NextResponse.json({ error: "unknown payment" }, { status: 404 });
    throw e;
  }
}
