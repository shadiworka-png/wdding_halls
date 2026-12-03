import { describe, expect, it } from "vitest";
import { buildManagerMonth, type ManagerBooking } from "./calendar";

const base = {
  month: { year: 2027, month: 3 },
  weekStartsOn: 0,
  today: "2027-03-10",
  horizon: "2028-03-10",
};
const booking = (over: Partial<ManagerBooking>): ManagerBooking => ({
  id: "b1",
  code: "MN-AAAAAA",
  date: "2027-03-15",
  period: "EVENING",
  status: "CONFIRMED",
  guests: 200,
  customerName: "عميل",
  ...over,
});
const day = (weeks: ReturnType<typeof buildManagerMonth>, date: string) =>
  weeks.flat().find((d) => d.date === date && d.inMonth)!;

describe("buildManagerMonth", () => {
  it("lists all three periods every day, free and blockable by default", () => {
    const weeks = buildManagerMonth({ ...base, rows: [], bookings: [] });
    const d = day(weeks, "2027-03-20");
    expect(d.summary).toBe("AVAILABLE");
    expect(d.periods.map((p) => [p.period, p.state, p.canBlock, p.canUnblock])).toEqual([
      ["MORNING", "AVAILABLE", true, false],
      ["EVENING", "AVAILABLE", true, false],
      ["FULL_DAY", "AVAILABLE", true, false],
    ]);
  });

  it("shows the booking that holds a period and applies the FULL_DAY rule", () => {
    const weeks = buildManagerMonth({ ...base, rows: [], bookings: [booking({})] });
    const d = day(weeks, "2027-03-15");
    const [morning, evening, full] = d.periods;
    expect(evening!.booking?.code).toBe("MN-AAAAAA");
    expect(evening!.state).toBe("BOOKED");
    expect(evening!.canBlock).toBe(false);
    expect(full!.state).toBe("BOOKED");
    expect(full!.booking).toBeNull();
    expect(full!.canBlock).toBe(false);
    expect(morning!.canBlock).toBe(true);
    expect(d.summary).toBe("PARTIAL");
  });

  it("marks hall blocks as re-openable, and their FULL_DAY effect as not", () => {
    const weeks = buildManagerMonth({
      ...base,
      rows: [
        {
          date: "2027-03-18",
          period: "FULL_DAY",
          state: "CLOSED",
          bookingId: null,
          reason: "صيانة",
        },
      ],
      bookings: [],
    });
    const d = day(weeks, "2027-03-18");
    expect(d.summary).toBe("CLOSED");
    const [morning, , full] = d.periods;
    expect(full!.closed).toEqual({ reason: "صيانة" });
    expect(full!.canUnblock).toBe(true);
    expect(morning!.state).toBe("CLOSED");
    expect(morning!.closed).toBeNull();
    expect(morning!.canBlock).toBe(false);
    expect(morning!.canUnblock).toBe(false);
  });

  it("locks past days", () => {
    const weeks = buildManagerMonth({
      ...base,
      rows: [
        { date: "2027-03-05", period: "MORNING", state: "CLOSED", bookingId: null, reason: null },
      ],
      bookings: [],
    });
    const d = day(weeks, "2027-03-05");
    expect(d.past).toBe(true);
    expect(d.summary).toBe("PAST");
    expect(d.periods.every((p) => !p.canBlock && !p.canUnblock)).toBe(true);
    expect(day(weeks, "2027-03-10").isToday).toBe(true);
  });
});
