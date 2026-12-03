import { describe, expect, it } from "vitest";
import { checkBlock, checkUnblock, conflictingPeriods } from "./blocking";

const base = { date: "2027-03-10", today: "2027-03-01", horizon: "2028-03-01" };

describe("conflictingPeriods", () => {
  it("FULL_DAY conflicts with every period; a half day with itself and FULL_DAY", () => {
    expect(conflictingPeriods("FULL_DAY")).toEqual(["MORNING", "EVENING", "FULL_DAY"]);
    expect(conflictingPeriods("MORNING")).toEqual(["MORNING", "FULL_DAY"]);
  });
});

describe("checkBlock", () => {
  it("allows closing a free period", () => {
    expect(checkBlock({ ...base, period: "EVENING", rows: [], activeBookingPeriods: [] })).toEqual({
      ok: true,
    });
  });

  it("refuses past dates and dates beyond the horizon", () => {
    expect(
      checkBlock({
        ...base,
        date: "2027-02-28",
        period: "EVENING",
        rows: [],
        activeBookingPeriods: [],
      }),
    ).toEqual({ ok: false, reason: "pastDate" });
    expect(
      checkBlock({
        ...base,
        date: "2028-03-02",
        period: "EVENING",
        rows: [],
        activeBookingPeriods: [],
      }),
    ).toEqual({ ok: false, reason: "dateOutOfRange" });
  });

  it("allows today", () => {
    expect(
      checkBlock({
        ...base,
        date: base.today,
        period: "MORNING",
        rows: [],
        activeBookingPeriods: [],
      }),
    ).toEqual({ ok: true });
  });

  it("never closes a slot a booking holds, including through FULL_DAY", () => {
    const taken = { ok: false, reason: "slotTaken" };
    expect(
      checkBlock({ ...base, period: "EVENING", rows: [], activeBookingPeriods: ["EVENING"] }),
    ).toEqual(taken);
    expect(
      checkBlock({ ...base, period: "FULL_DAY", rows: [], activeBookingPeriods: ["MORNING"] }),
    ).toEqual(taken);
    expect(
      checkBlock({ ...base, period: "MORNING", rows: [], activeBookingPeriods: ["FULL_DAY"] }),
    ).toEqual(taken);
    expect(
      checkBlock({
        ...base,
        period: "EVENING",
        rows: [{ period: "EVENING", state: "PENDING", bookingId: "b1" }],
        activeBookingPeriods: [],
      }),
    ).toEqual(taken);
  });

  it("allows the other half of a day that has a half-day booking", () => {
    expect(
      checkBlock({ ...base, period: "MORNING", rows: [], activeBookingPeriods: ["EVENING"] }),
    ).toEqual({
      ok: true,
    });
  });

  it("reports a period that is already closed, directly or by a FULL_DAY block", () => {
    const closed = { ok: false, reason: "alreadyClosed" };
    expect(
      checkBlock({
        ...base,
        period: "MORNING",
        rows: [{ period: "MORNING", state: "CLOSED", bookingId: null }],
        activeBookingPeriods: [],
      }),
    ).toEqual(closed);
    expect(
      checkBlock({
        ...base,
        period: "EVENING",
        rows: [{ period: "FULL_DAY", state: "CLOSED", bookingId: null }],
        activeBookingPeriods: [],
      }),
    ).toEqual(closed);
  });

  it("allows closing the full day when only the morning is closed", () => {
    expect(
      checkBlock({
        ...base,
        period: "FULL_DAY",
        rows: [{ period: "MORNING", state: "CLOSED", bookingId: null }],
        activeBookingPeriods: [],
      }),
    ).toEqual({ ok: true });
  });
});

describe("checkUnblock", () => {
  it("re-opens only a period the hall closed", () => {
    const rows = [
      { period: "MORNING" as const, state: "CLOSED" as const, bookingId: null },
      { period: "EVENING" as const, state: "BOOKED" as const, bookingId: "b1" },
    ];
    expect(checkUnblock({ ...base, period: "MORNING", rows })).toEqual({ ok: true });
    expect(checkUnblock({ ...base, period: "EVENING", rows })).toEqual({
      ok: false,
      reason: "notBlocked",
    });
    expect(checkUnblock({ ...base, period: "FULL_DAY", rows })).toEqual({
      ok: false,
      reason: "notBlocked",
    });
  });

  it("refuses past dates", () => {
    expect(
      checkUnblock({
        ...base,
        date: "2027-02-01",
        period: "MORNING",
        rows: [{ period: "MORNING", state: "CLOSED", bookingId: null }],
      }),
    ).toEqual({ ok: false, reason: "pastDate" });
  });
});
