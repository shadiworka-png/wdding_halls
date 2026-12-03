/**
 * A-07: disputes between a customer and a hall. Pure rules; the server
 * (src/server/admin/disputes.ts) enforces them inside a transaction.
 */
import type { BookingStatusValue } from "@/lib/bookings/state-machine";

export const DISPUTE_ACTIONS = ["NONE", "REFUND", "CANCEL_BOOKING", "CONFIRM_BOOKING"] as const;
export type DisputeActionValue = (typeof DISPUTE_ACTIONS)[number];

/** A dispute needs money on the table: the deposit must have been paid. */
const DISPUTABLE: readonly BookingStatusValue[] = [
  "AWAITING_HALL_CONFIRMATION",
  "CONFIRMED",
  "COMPLETED",
  "CANCELLED",
  "REJECTED",
];

export function canOpenDispute(booking: {
  status: BookingStatusValue;
  paid: boolean;
  hasOpenDispute: boolean;
}): boolean {
  return booking.paid && !booking.hasOpenDispute && DISPUTABLE.includes(booking.status);
}

/**
 * What the admin may do when resolving, given the booking's status now and
 * what the platform still holds. Every action stays inside the booking
 * state machine:
 *  - REFUND: part or all of what the platform still holds;
 *  - CANCEL_BOOKING: platform cancellation (100% refund) of a live booking;
 *  - CONFIRM_BOOKING: override a hall that has not answered a paid request.
 */
export function disputeActionsFor(booking: {
  status: BookingStatusValue;
  heldByPlatform: number;
}): DisputeActionValue[] {
  const actions: DisputeActionValue[] = ["NONE"];
  if (booking.heldByPlatform > 0) actions.push("REFUND");
  if (booking.status === "AWAITING_HALL_CONFIRMATION" || booking.status === "CONFIRMED")
    actions.push("CANCEL_BOOKING");
  if (booking.status === "AWAITING_HALL_CONFIRMATION") actions.push("CONFIRM_BOOKING");
  return actions;
}
