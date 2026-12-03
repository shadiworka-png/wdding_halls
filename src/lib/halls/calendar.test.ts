import { describe, expect, it } from "vitest";
import { buildCalendarMonth } from "./calendar";
import { toCalendarView } from "./calendar-view";
import type { Occupancy } from "./availability";
import type { PriceRow } from "./pricing";

const pricing: PriceRow[] = [
  { period: "MORNING", dayType: "WEEKDAY", price: 1_000_000 },
  { period: "EVENING", dayType: "WEEKDAY", price: 2_000_000 },
  { period: "EVENING", dayType: "WEEKEND", price: 2_500_000 },
  { period: "FULL_DAY", dayType: "WEEKDAY", price: 3_000_000 },
];

function build(occupancy: Record<string, Occupancy[]> = {}, today = "2026-12-03") {
  const weeks = buildCalendarMonth({
    month: { year: 2026, month: 12 },
    weekStartsOn: 0,
    today,
    horizon: "2026-12-20",
    pricing,
    occupancy: new Map(Object.entries(occupancy)),
    rules: { weekendDays: [4, 5], seasons: [] },
  });
  return { weeks, day: (d: string) => weeks.flat().find((x) => x.date === d)! };
}

describe("hall month calendar", () => {
  it("marks past days, days outside the month and days beyond the horizon", () => {
    const { weeks, day } = build();
    expect(weeks.length).toBe(5);
    expect(day("2026-11-29").inMonth).toBe(false);
    expect(day("2026-12-02").summary).toBe("PAST");
    expect(day("2026-12-07").summary).toBe("AVAILABLE");
    expect(day("2026-12-21").summary).toBe("CLOSED");
    expect(day("2026-12-21").periods.every((p) => p.state === "CLOSED")).toBe(true);
  });

  it("lists each offered period with the price for that day type", () => {
    const { day } = build();
    // Monday: weekday prices, all three periods.
    expect(day("2026-12-07").periods).toEqual([
      { period: "MORNING", price: 1_000_000, state: "AVAILABLE" },
      { period: "EVENING", price: 2_000_000, state: "AVAILABLE" },
      { period: "FULL_DAY", price: 3_000_000, state: "AVAILABLE" },
    ]);
    // Thursday: weekend. MORNING falls back to the weekday price; FULL_DAY has
    // no weekend price but falls back too.
    expect(day("2026-12-10").dayType).toBe("WEEKEND");
    expect(day("2026-12-10").periods.map((p) => [p.period, p.price])).toEqual([
      ["MORNING", 1_000_000],
      ["EVENING", 2_500_000],
      ["FULL_DAY", 3_000_000],
    ]);
  });

  it("applies the FULL_DAY conflict rule per day", () => {
    const { day } = build({
      "2026-12-08": [{ period: "FULL_DAY", state: "BOOKED" }],
      "2026-12-09": [{ period: "EVENING", state: "PENDING" }],
      "2026-12-14": [
        { period: "MORNING", state: "CLOSED" },
        { period: "EVENING", state: "CLOSED" },
      ],
    });
    expect(day("2026-12-08").summary).toBe("BOOKED");
    expect(day("2026-12-08").periods.map((p) => p.state)).toEqual(["BOOKED", "BOOKED", "BOOKED"]);
    expect(day("2026-12-09").summary).toBe("PARTIAL");
    expect(day("2026-12-09").periods.map((p) => p.state)).toEqual([
      "AVAILABLE",
      "PENDING",
      "PENDING",
    ]);
    expect(day("2026-12-14").summary).toBe("CLOSED");
  });

  it("formats Gregorian and Hijri labels for display", () => {
    const { weeks } = build();
    const view = toCalendarView({
      month: { year: 2026, month: 12 },
      weeks,
      today: "2026-12-03",
      currency: "SAR",
      digits: "latn",
    });
    expect(view.title).toContain("2026");
    expect(view.hijriTitle).toContain("1448");
    expect(view.weekdays).toHaveLength(7);
    const dec3 = view.weeks.flat().find((d) => d.date === "2026-12-03")!;
    expect(dec3.isToday).toBe(true);
    expect(dec3.dayNumber).toBe("3");
    expect(dec3.hijriLabel).toContain("1448");
    expect(view.weeks.flat().find((d) => d.date === "2026-12-01")!.hijriMonth).not.toBeNull();
    expect(view.weeks.flat()[0]!.hijriMonth).toBeNull();
  });
});
