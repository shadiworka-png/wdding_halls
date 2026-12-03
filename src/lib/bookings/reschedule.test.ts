import { describe, expect, it } from "vitest";
import { overlappingPeriods, rescheduleEligibility, rescheduleTargetError } from "./reschedule";

const base = {
  status: "CONFIRMED",
  eventDate: "2027-03-01",
  today: "2027-01-01",
  minDaysBefore: 30,
  approvedCount: 0,
  maxPerBooking: 1,
  hasPending: false,
};

describe("rescheduleEligibility (C-15)", () => {
  it("allows a confirmed booking at least 30 days ahead", () => {
    expect(rescheduleEligibility(base)).toEqual({ ok: true });
    expect(rescheduleEligibility({ ...base, today: "2027-01-30" })).toEqual({ ok: true });
  });

  it("refuses closer than the minimum", () => {
    expect(rescheduleEligibility({ ...base, today: "2027-01-31" })).toEqual({
      ok: false,
      reason: "tooLateToReschedule",
    });
  });

  it("is one free move only", () => {
    expect(rescheduleEligibility({ ...base, approvedCount: 1 })).toEqual({
      ok: false,
      reason: "rescheduleUsed",
    });
  });

  it("allows one open request at a time", () => {
    expect(rescheduleEligibility({ ...base, hasPending: true })).toEqual({
      ok: false,
      reason: "reschedulePending",
    });
  });

  it.each(["AWAITING_PAYMENT", "AWAITING_HALL_CONFIRMATION", "COMPLETED", "CANCELLED"])(
    "refuses a %s booking",
    (status) =>
      expect(rescheduleEligibility({ ...base, status })).toEqual({
        ok: false,
        reason: "notConfirmed",
      }),
  );
});

describe("rescheduleTargetError", () => {
  const from = { date: "2027-03-01", period: "EVENING" };
  const ctx = { from, today: "2027-01-01", horizon: "2028-06-30" };
  it("refuses the same slot, past dates and dates beyond the horizon", () => {
    expect(rescheduleTargetError({ ...ctx, to: from })).toBe("sameSlot");
    expect(rescheduleTargetError({ ...ctx, to: { date: "2027-01-01", period: "EVENING" } })).toBe(
      "dateOutOfRange",
    );
    expect(rescheduleTargetError({ ...ctx, to: { date: "2028-07-01", period: "EVENING" } })).toBe(
      "dateOutOfRange",
    );
  });
  it("accepts another period on the same date, or another date", () => {
    expect(rescheduleTargetError({ ...ctx, to: { date: "2027-03-01", period: "MORNING" } })).toBe(
      null,
    );
    expect(rescheduleTargetError({ ...ctx, to: { date: "2027-04-01", period: "EVENING" } })).toBe(
      null,
    );
  });
});

describe("overlappingPeriods", () => {
  it("FULL_DAY overlaps both halves", () => {
    expect(overlappingPeriods("FULL_DAY")).toEqual(["MORNING", "EVENING", "FULL_DAY"]);
    expect(overlappingPeriods("MORNING")).toEqual(["MORNING", "FULL_DAY"]);
  });
});
