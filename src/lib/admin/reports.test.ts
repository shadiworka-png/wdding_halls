import { describe, expect, it } from "vitest";
import { buildPlatformReport, type PlatformReportInput } from "./reports";

const hall = (id: string, city = "الرياض", area = "الملقا") => ({
  hallId: id,
  hallName: `قاعة ${id}`,
  city,
  area,
});

describe("buildPlatformReport (A-10)", () => {
  const input: PlatformReportInput = {
    year: 2027,
    timezone: "Asia/Riyadh",
    bookings: [
      {
        ...hall("a"),
        createdAt: new Date("2027-01-10T10:00:00Z"),
        date: "2027-03-05",
        status: "COMPLETED",
        total: 1_000_000,
      },
      {
        ...hall("a"),
        createdAt: new Date("2027-01-11T10:00:00Z"),
        date: "2027-03-06",
        status: "CONFIRMED",
        total: 500_000,
      },
      {
        ...hall("b", "جدة", "الشاطئ"),
        createdAt: new Date("2027-02-01T10:00:00Z"),
        date: "2027-04-01",
        status: "CANCELLED",
        total: 800_000,
      },
      {
        ...hall("b", "جدة", "الشاطئ"),
        createdAt: new Date("2027-02-02T10:00:00Z"),
        date: "2027-04-02",
        status: "EXPIRED",
        total: 800_000,
      },
      // Created on 31 Dec 22:30 UTC = 1 Jan 01:30 in Riyadh: counts in January 2027.
      {
        ...hall("b", "جدة", "الشاطئ"),
        createdAt: new Date("2026-12-31T22:30:00Z"),
        date: "2027-05-01",
        status: "CONFIRMED",
        total: 300_000,
      },
      // Another year's event.
      {
        ...hall("a"),
        createdAt: new Date("2026-06-01T10:00:00Z"),
        date: "2026-07-01",
        status: "COMPLETED",
        total: 999_999,
      },
    ],
    txns: [
      {
        createdAt: new Date("2027-01-10T11:00:00Z"),
        type: "DEPOSIT",
        status: "SUCCEEDED",
        amount: 250_000,
      },
      {
        createdAt: new Date("2027-01-10T11:00:00Z"),
        type: "DEPOSIT",
        status: "FAILED",
        amount: 250_000,
      },
      {
        createdAt: new Date("2027-03-07T11:00:00Z"),
        type: "COMMISSION",
        status: "SUCCEEDED",
        amount: 100_000,
      },
      {
        createdAt: new Date("2027-03-07T11:00:00Z"),
        type: "PAYOUT",
        status: "SUCCEEDED",
        amount: 150_000,
      },
      {
        createdAt: new Date("2027-02-03T11:00:00Z"),
        type: "REFUND",
        status: "SUCCEEDED",
        amount: 100_000,
      },
    ],
    users: [
      { createdAt: new Date("2027-01-02T10:00:00Z"), role: "CUSTOMER" },
      { createdAt: new Date("2027-01-03T10:00:00Z"), role: "HALL_MANAGER" },
      { createdAt: new Date("2027-01-03T10:00:00Z"), role: "HALL_STAFF" },
      { createdAt: new Date("2026-01-03T10:00:00Z"), role: "CUSTOMER" },
    ],
  };
  const r = buildPlatformReport(input);

  it("counts requests by creation month in the platform time zone", () => {
    expect(r.months[0]!.requests).toBe(3);
    expect(r.months[1]!.requests).toBe(2);
    expect(r.totals.requests).toBe(5);
  });

  it("values confirmed and completed bookings by event month", () => {
    expect(r.months[2]!.bookingValue).toBe(1_500_000);
    expect(r.months[4]!.bookingValue).toBe(300_000);
    expect(r.totals.bookingValue).toBe(1_800_000);
  });

  it("adds up succeeded money movements by month", () => {
    expect(r.totals).toMatchObject({
      deposits: 250_000,
      refunds: 100_000,
      commission: 100_000,
      payouts: 150_000,
    });
    expect(r.months[2]!.commission).toBe(100_000);
  });

  it("counts new customers and managers, ranks halls and areas, and outcomes", () => {
    expect(r.totals.newCustomers).toBe(1);
    expect(r.totals.newManagers).toBe(1);
    expect(r.topHalls[0]).toMatchObject({ hallId: "a", bookings: 2, value: 1_500_000 });
    expect(r.topAreas[0]).toMatchObject({ city: "الرياض", area: "الملقا", bookings: 2 });
    expect(r.outcomes).toEqual({ CONFIRMED: 3, CANCELLED: 1, REJECTED: 0, EXPIRED: 1 });
  });
});
