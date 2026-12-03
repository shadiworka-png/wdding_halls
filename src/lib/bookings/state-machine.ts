/**
 * Booking status machine (SPEC §4.2). The only allowed transitions; the
 * server refuses anything else. Pure, unit-tested in state-machine.test.ts.
 */
export const BOOKING_STATUSES = [
  "AWAITING_PAYMENT",
  "AWAITING_HALL_CONFIRMATION",
  "CONFIRMED",
  "COMPLETED",
  "EXPIRED",
  "REJECTED",
  "CANCELLED",
] as const;
export type BookingStatusValue = (typeof BOOKING_STATUSES)[number];

/** Statuses that hold the slot (matches the partial unique index in SQL). */
export const ACTIVE_BOOKING_STATUSES = [
  "AWAITING_PAYMENT",
  "AWAITING_HALL_CONFIRMATION",
  "CONFIRMED",
] as const satisfies readonly BookingStatusValue[];

export type BookingEvent =
  | "PAY" // deposit paid (or bank receipt verified)
  | "PAYMENT_TIMEOUT"
  | "HALL_CONFIRM"
  | "HALL_REJECT"
  | "CONFIRM_TIMEOUT"
  | "CANCEL"
  | "EVENT_PASSED";

const TRANSITIONS: Record<BookingStatusValue, Partial<Record<BookingEvent, BookingStatusValue>>> = {
  AWAITING_PAYMENT: {
    PAY: "AWAITING_HALL_CONFIRMATION",
    PAYMENT_TIMEOUT: "EXPIRED",
    CANCEL: "CANCELLED",
  },
  AWAITING_HALL_CONFIRMATION: {
    HALL_CONFIRM: "CONFIRMED",
    HALL_REJECT: "REJECTED",
    CONFIRM_TIMEOUT: "REJECTED",
    CANCEL: "CANCELLED",
  },
  CONFIRMED: { CANCEL: "CANCELLED", EVENT_PASSED: "COMPLETED" },
  COMPLETED: {},
  EXPIRED: {},
  REJECTED: {},
  CANCELLED: {},
};

/** The status after `event`, or null if the transition is not allowed. */
export function nextBookingStatus(
  from: BookingStatusValue,
  event: BookingEvent,
): BookingStatusValue | null {
  return TRANSITIONS[from][event] ?? null;
}

export function isActiveBooking(status: BookingStatusValue): boolean {
  return (ACTIVE_BOOKING_STATUSES as readonly string[]).includes(status);
}

export function isTerminal(status: BookingStatusValue): boolean {
  return Object.keys(TRANSITIONS[status]).length === 0;
}

/** Every (from, to) pair the machine allows; used by tests and docs. */
export function allowedTransitions(): [BookingStatusValue, BookingStatusValue][] {
  const pairs = new Set<string>();
  for (const from of BOOKING_STATUSES)
    for (const to of Object.values(TRANSITIONS[from])) pairs.add(`${from}>${to}`);
  return [...pairs].map((p) => p.split(">") as [BookingStatusValue, BookingStatusValue]);
}
