import { t } from "@/lib/i18n";
import type { BookingStatusValue } from "@/lib/bookings/state-machine";
import { Badge, type BadgeProps } from "@/components/ui/badge";

const variant: Record<BookingStatusValue, BadgeProps["variant"]> = {
  AWAITING_PAYMENT: "pending",
  AWAITING_HALL_CONFIRMATION: "pending",
  CONFIRMED: "success",
  COMPLETED: "neutral",
  EXPIRED: "closed",
  REJECTED: "danger",
  CANCELLED: "closed",
};

/** Booking status: colour AND a text label, never colour alone. */
export function BookingStatusBadge({ status }: { status: BookingStatusValue }) {
  return (
    <Badge variant={variant[status]}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {t.booking.status[status]}
    </Badge>
  );
}
