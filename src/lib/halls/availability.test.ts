import { describe, expect, it } from "vitest";
import {
  isPeriodFree,
  resolvePeriodStates,
  slotStateForBooking,
  summarizeDay,
  type Occupancy,
} from "./availability";

const ALL = ["MORNING", "EVENING", "FULL_DAY"] as const;

describe("slot conflicts", () => {
  it("everything is free with no occupancy", () => {
    expect(resolvePeriodStates([])).toEqual({
      MORNING: "AVAILABLE",
      EVENING: "AVAILABLE",
      FULL_DAY: "AVAILABLE",
    });
  });

  it("a FULL_DAY booking blocks MORNING and EVENING", () => {
    const s = resolvePeriodStates([{ period: "FULL_DAY", state: "BOOKED" }]);
    expect(s).toEqual({ MORNING: "BOOKED", EVENING: "BOOKED", FULL_DAY: "BOOKED" });
  });

  it("a MORNING booking blocks FULL_DAY but not EVENING", () => {
    const s = resolvePeriodStates([{ period: "MORNING", state: "BOOKED" }]);
    expect(s).toEqual({ MORNING: "BOOKED", EVENING: "AVAILABLE", FULL_DAY: "BOOKED" });
  });

  it("an EVENING hold blocks FULL_DAY as pending", () => {
    const s = resolvePeriodStates([{ period: "EVENING", state: "PENDING" }]);
    expect(s).toEqual({ MORNING: "AVAILABLE", EVENING: "PENDING", FULL_DAY: "PENDING" });
  });

  it("the most serious state wins: BOOKED > PENDING > CLOSED", () => {
    const entries: Occupancy[] = [
      { period: "MORNING", state: "CLOSED" },
      { period: "EVENING", state: "BOOKED" },
      { period: "EVENING", state: "PENDING" },
    ];
    const s = resolvePeriodStates(entries);
    expect(s.MORNING).toBe("CLOSED");
    expect(s.EVENING).toBe("BOOKED");
    expect(s.FULL_DAY).toBe("BOOKED");
    expect(isPeriodFree(entries, "MORNING")).toBe(false);
  });

  it("maps booking statuses to slot states; terminal statuses free the slot", () => {
    expect(slotStateForBooking("AWAITING_PAYMENT")).toBe("PENDING");
    expect(slotStateForBooking("AWAITING_HALL_CONFIRMATION")).toBe("PENDING");
    expect(slotStateForBooking("CONFIRMED")).toBe("BOOKED");
    for (const s of ["COMPLETED", "EXPIRED", "REJECTED", "CANCELLED"]) {
      expect(slotStateForBooking(s)).toBeNull();
    }
  });
});

describe("day summary", () => {
  const free = resolvePeriodStates([]);

  it("is AVAILABLE when every offered period is free", () => {
    expect(summarizeDay(free, ALL, false)).toBe("AVAILABLE");
  });

  it("is PARTIAL when some offered periods are free", () => {
    const s = resolvePeriodStates([{ period: "MORNING", state: "BOOKED" }]);
    expect(summarizeDay(s, ALL, false)).toBe("PARTIAL");
  });

  it("only counts periods the hall offers", () => {
    const s = resolvePeriodStates([{ period: "EVENING", state: "BOOKED" }]);
    expect(summarizeDay(s, ["EVENING"], false)).toBe("BOOKED");
    expect(summarizeDay(s, ["MORNING"], false)).toBe("AVAILABLE");
  });

  it("is the most serious state when nothing is free", () => {
    const s = resolvePeriodStates([
      { period: "MORNING", state: "CLOSED" },
      { period: "EVENING", state: "PENDING" },
    ]);
    expect(summarizeDay(s, ALL, false)).toBe("PENDING");
    const closed = resolvePeriodStates([{ period: "FULL_DAY", state: "CLOSED" }]);
    expect(summarizeDay(closed, ALL, false)).toBe("CLOSED");
  });

  it("is CLOSED when the hall offers no period that day, and PAST for past days", () => {
    expect(summarizeDay(free, [], false)).toBe("CLOSED");
    expect(summarizeDay(free, ALL, true)).toBe("PAST");
  });
});
