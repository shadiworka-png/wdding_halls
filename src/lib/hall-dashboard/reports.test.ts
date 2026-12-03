import { describe, expect, it } from "vitest";
import { buildHallReport, daysInMonth, type ReportBooking } from "./reports";

const b = (over: Partial<ReportBooking>): ReportBooking => ({
  hallId: "h1",
  date: "2027-01-10",
  status: "CONFIRMED",
  total: 1_000_000,
  packageName: null,
  cancelledBy: null,
  ...over,
});

describe("daysInMonth", () => {
  it("handles month lengths and leap years", () => {
    expect(daysInMonth(2027, 1)).toBe(31);
    expect(daysInMonth(2027, 2)).toBe(28);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2027, 4)).toBe(30);
    expect(daysInMonth(2027, 12)).toBe(31);
  });
});

describe("buildHallReport", () => {
  it("counts occupancy by booked days per hall, once per day", () => {
    const r = buildHallReport({
      year: 2027,
      hallCount: 2,
      bookings: [
        b({ date: "2027-01-10" }),
        b({ date: "2027-01-10" }), // second booking the same day (other period): same day
        b({ hallId: "h2", date: "2027-01-10", status: "COMPLETED" }),
        b({ date: "2027-01-11", status: "AWAITING_HALL_CONFIRMATION" }), // not realised
      ],
    });
    const jan = r.months[0]!;
    expect(jan).toMatchObject({
      bookings: 3,
      bookedDays: 2,
      availableDays: 62,
      revenue: 3_000_000,
    });
    expect(jan.occupancy).toBe(3.2);
    expect(r.months).toHaveLength(12);
    expect(r.totals.availableDays).toBe(365 * 2);
  });

  it("ignores bookings outside the year", () => {
    const r = buildHallReport({ year: 2027, hallCount: 1, bookings: [b({ date: "2026-12-31" })] });
    expect(r.totals.bookings).toBe(0);
    expect(r.totals.occupancy).toBe(0);
  });

  it("ranks packages by realised bookings", () => {
    const r = buildHallReport({
      year: 2027,
      hallCount: 1,
      bookings: [
        b({ packageName: "الذهبية", total: 500 }),
        b({ packageName: "الأساسية", total: 100 }),
        b({ packageName: "الذهبية", total: 500, date: "2027-02-01" }),
        b({ packageName: "الأساسية", status: "CANCELLED", cancelledBy: "CUSTOMER" }),
      ],
    });
    expect(r.topPackages).toEqual([
      { name: "الذهبية", bookings: 2, revenue: 1000 },
      { name: "الأساسية", bookings: 1, revenue: 100 },
    ]);
  });

  it("breaks down cancellations, rejections and expiries", () => {
    const r = buildHallReport({
      year: 2027,
      hallCount: 1,
      bookings: [
        b({ status: "CANCELLED", cancelledBy: "CUSTOMER" }),
        b({ status: "CANCELLED", cancelledBy: "CUSTOMER", date: "2027-03-02" }),
        b({ status: "CANCELLED", cancelledBy: "HALL" }),
        b({ status: "REJECTED" }),
        b({ status: "EXPIRED" }),
      ],
    });
    expect(r.cancellations).toEqual({ CUSTOMER: 2, HALL: 1, PLATFORM: 0, REJECTED: 1, EXPIRED: 1 });
    expect(r.months[0]!.cancelled).toBe(2);
    expect(r.months[2]!.cancelled).toBe(1);
    expect(r.totals.revenue).toBe(0);
  });

  it("reports zero occupancy when there are no halls", () => {
    expect(buildHallReport({ year: 2027, hallCount: 0, bookings: [] }).totals.occupancy).toBe(0);
  });
});
