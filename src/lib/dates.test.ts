import { describe, expect, it } from "vitest";
import {
  addDays,
  addMonths,
  daysBetween,
  monthGrid,
  parseIsoDate,
  parseMonth,
  todayIn,
  weekdayOf,
} from "./dates";

describe("calendar dates", () => {
  it("parses only real YYYY-MM-DD days", () => {
    expect(parseIsoDate("2027-02-28")?.toISOString()).toBe("2027-02-28T00:00:00.000Z");
    expect(parseIsoDate("2027-02-29")).toBeNull();
    expect(parseIsoDate("2028-02-29")).not.toBeNull();
    expect(parseIsoDate("2027-13-01")).toBeNull();
    expect(parseIsoDate("27-01-01")).toBeNull();
    expect(parseIsoDate("2027-01-01T00:00")).toBeNull();
    expect(parseIsoDate(undefined)).toBeNull();
  });

  it("adds days across months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-03-01", -1)).toBe("2027-02-28");
    expect(daysBetween("2026-12-03", "2027-01-02")).toBe(30);
  });

  it("computes today in the platform time zone, not UTC", () => {
    // 22:30 UTC on 3 Dec is already 4 Dec in Riyadh (UTC+3).
    const now = new Date("2026-12-03T22:30:00Z");
    expect(todayIn("Asia/Riyadh", now)).toBe("2026-12-04");
    expect(todayIn("UTC", now)).toBe("2026-12-03");
  });

  it("handles months", () => {
    expect(parseMonth("2027-01")).toEqual({ year: 2027, month: 1 });
    expect(parseMonth("2027-00")).toBeNull();
    expect(parseMonth("2027-1")).toBeNull();
    expect(addMonths({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 });
    expect(addMonths({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 });
    expect(addMonths({ year: 2026, month: 12 }, 18)).toEqual({ year: 2028, month: 6 });
  });

  it("builds full weeks starting on the configured weekday", () => {
    // December 2026 starts on a Tuesday.
    expect(weekdayOf("2026-12-01")).toBe(2);
    const sunday = monthGrid({ year: 2026, month: 12 }, 0);
    expect(sunday[0]![0]).toBe("2026-11-29");
    expect(sunday.every((w) => w.length === 7)).toBe(true);
    expect(sunday.flat()).toContain("2026-12-31");
    expect(sunday.at(-1)!.at(-1)).toBe("2027-01-02");
    const saturday = monthGrid({ year: 2026, month: 12 }, 6);
    expect(saturday[0]![0]).toBe("2026-11-28");
    expect(weekdayOf(saturday[0]![0]!)).toBe(6);
  });
});
