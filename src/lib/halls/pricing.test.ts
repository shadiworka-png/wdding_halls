import { describe, expect, it } from "vitest";
import { dayTypeFor, offeredPeriods, priceFor, startingPrice, type PriceRow } from "./pricing";

const rules = {
  weekendDays: [4, 5], // Thursday, Friday
  seasons: [{ name: "Eid", from: "2027-03-08", to: "2027-03-12" }],
};

describe("day type", () => {
  it("uses the configured weekend days", () => {
    expect(dayTypeFor("2026-12-02", rules)).toBe("WEEKDAY"); // Wednesday
    expect(dayTypeFor("2026-12-03", rules)).toBe("WEEKEND"); // Thursday
    expect(dayTypeFor("2026-12-04", rules)).toBe("WEEKEND"); // Friday
    expect(dayTypeFor("2026-12-05", rules)).toBe("WEEKDAY"); // Saturday
    expect(dayTypeFor("2026-12-05", { ...rules, weekendDays: [5, 6] })).toBe("WEEKEND");
  });

  it("seasons win over weekends, inclusive at both ends", () => {
    expect(dayTypeFor("2027-03-08", rules)).toBe("SEASON");
    expect(dayTypeFor("2027-03-11", rules)).toBe("SEASON"); // a Thursday
    expect(dayTypeFor("2027-03-12", rules)).toBe("SEASON");
    expect(dayTypeFor("2027-03-13", rules)).toBe("WEEKDAY");
  });
});

describe("price lookup", () => {
  const rows: PriceRow[] = [
    { period: "EVENING", dayType: "WEEKDAY", price: 2_000_000 },
    { period: "EVENING", dayType: "WEEKEND", price: 2_500_000 },
    { period: "FULL_DAY", dayType: "WEEKEND", price: 3_500_000 },
    { period: "MORNING", dayType: "WEEKDAY", price: 1_200_000 },
    { period: "MORNING", dayType: "SEASON", price: 1_800_000 },
  ];

  it("uses the exact day type when set", () => {
    expect(priceFor(rows, "EVENING", "WEEKEND")).toBe(2_500_000);
    expect(priceFor(rows, "MORNING", "SEASON")).toBe(1_800_000);
  });

  it("falls back SEASON -> WEEKEND -> WEEKDAY and WEEKEND -> WEEKDAY", () => {
    expect(priceFor(rows, "EVENING", "SEASON")).toBe(2_500_000);
    expect(priceFor(rows, "MORNING", "WEEKEND")).toBe(1_200_000);
  });

  it("never falls back to a dearer day type for weekdays", () => {
    expect(priceFor(rows, "FULL_DAY", "WEEKDAY")).toBeNull();
  });

  it("lists offered periods in display order", () => {
    expect(offeredPeriods(rows, "WEEKDAY").map((o) => o.period)).toEqual(["MORNING", "EVENING"]);
    expect(offeredPeriods(rows, "WEEKEND")).toEqual([
      { period: "MORNING", price: 1_200_000 },
      { period: "EVENING", price: 2_500_000 },
      { period: "FULL_DAY", price: 3_500_000 },
    ]);
  });

  it("starting price is the lowest listed price", () => {
    expect(startingPrice(rows)).toBe(1_200_000);
    expect(startingPrice(rows, "EVENING")).toBe(2_000_000);
    expect(startingPrice([], "EVENING")).toBeNull();
  });
});
