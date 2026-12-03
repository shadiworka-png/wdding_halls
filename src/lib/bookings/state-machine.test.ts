import { describe, expect, it } from "vitest";
import {
  BOOKING_STATUSES,
  allowedTransitions,
  isActiveBooking,
  isTerminal,
  nextBookingStatus,
  type BookingEvent,
} from "./state-machine";

const EVENTS: BookingEvent[] = [
  "PAY",
  "PAYMENT_TIMEOUT",
  "HALL_CONFIRM",
  "HALL_REJECT",
  "CONFIRM_TIMEOUT",
  "CANCEL",
  "EVENT_PASSED",
];

describe("booking state machine", () => {
  it("allows exactly the SPEC §4.2 transitions", () => {
    expect(new Set(allowedTransitions().map(([a, b]) => `${a}>${b}`))).toEqual(
      new Set([
        "AWAITING_PAYMENT>AWAITING_HALL_CONFIRMATION",
        "AWAITING_PAYMENT>EXPIRED",
        "AWAITING_PAYMENT>CANCELLED",
        "AWAITING_HALL_CONFIRMATION>CONFIRMED",
        "AWAITING_HALL_CONFIRMATION>REJECTED",
        "AWAITING_HALL_CONFIRMATION>CANCELLED",
        "CONFIRMED>CANCELLED",
        "CONFIRMED>COMPLETED",
      ]),
    );
  });

  it("follows the happy path", () => {
    expect(nextBookingStatus("AWAITING_PAYMENT", "PAY")).toBe("AWAITING_HALL_CONFIRMATION");
    expect(nextBookingStatus("AWAITING_HALL_CONFIRMATION", "HALL_CONFIRM")).toBe("CONFIRMED");
    expect(nextBookingStatus("CONFIRMED", "EVENT_PASSED")).toBe("COMPLETED");
  });

  it("times out to EXPIRED and REJECTED", () => {
    expect(nextBookingStatus("AWAITING_PAYMENT", "PAYMENT_TIMEOUT")).toBe("EXPIRED");
    expect(nextBookingStatus("AWAITING_HALL_CONFIRMATION", "CONFIRM_TIMEOUT")).toBe("REJECTED");
  });

  it("refuses everything else", () => {
    expect(nextBookingStatus("AWAITING_PAYMENT", "HALL_CONFIRM")).toBeNull();
    expect(nextBookingStatus("CONFIRMED", "PAY")).toBeNull();
    expect(nextBookingStatus("AWAITING_HALL_CONFIRMATION", "PAY")).toBeNull();
    expect(nextBookingStatus("CONFIRMED", "HALL_REJECT")).toBeNull();
  });

  it("terminal statuses accept no event", () => {
    for (const s of ["COMPLETED", "EXPIRED", "REJECTED", "CANCELLED"] as const) {
      expect(isTerminal(s)).toBe(true);
      for (const e of EVENTS) expect(nextBookingStatus(s, e)).toBeNull();
    }
  });

  it("only awaiting-payment, awaiting-confirmation and confirmed hold the slot", () => {
    expect(BOOKING_STATUSES.filter(isActiveBooking)).toEqual([
      "AWAITING_PAYMENT",
      "AWAITING_HALL_CONFIRMATION",
      "CONFIRMED",
    ]);
  });
});
