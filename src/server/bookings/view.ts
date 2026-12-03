import "server-only";
import { fmt, t } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/format";
import type { Booking } from "@prisma/client";
import type { Settings } from "@/server/settings/defaults";
import { cancellationPreview, type Actor } from "./service";

/** The text a cancel dialog shows before the user confirms, or null if they cannot cancel. */
export function cancelDialogText(
  actor: Actor,
  booking: Pick<Booking, "status" | "depositAmount" | "date" | "customerId" | "currency"> & {
    hall: { managerId: string };
  },
  settings: Settings,
): string | null {
  const q = cancellationPreview(actor, booking, settings);
  if (!q || !q.allowed) return null;
  if (booking.status === "AWAITING_PAYMENT") return t.booking.cancelUnpaid;
  if (q.refundAmount === 0) return t.booking.cancelNoRefund;
  return fmt(t.booking.cancelRefund, {
    amount: formatMoney(q.refundAmount, booking.currency, settings.digits),
    percent: formatNumber(q.refundPercent, settings.digits),
  });
}
