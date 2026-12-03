import { describe, expect, it } from "vitest";
import {
  dueDayThreshold,
  dueHourThreshold,
  hoursLeft,
  parseThresholdList,
  reminderKey,
} from "./reminders";

const H = 3_600_000;
const start = new Date("2026-12-03T00:00:00Z");
const at = (h: number) => new Date(start.getTime() + h * H);

describe("dueHourThreshold", () => {
  const deadline = at(48); // 48h confirmation window
  it("is null before the first threshold", () => {
    expect(dueHourThreshold(start, deadline, at(23), [24, 6])).toBeNull();
  });
  it("picks the 24h reminder, then the 6h one", () => {
    expect(dueHourThreshold(start, deadline, at(24), [24, 6])).toBe(24);
    expect(dueHourThreshold(start, deadline, at(41), [24, 6])).toBe(24);
    expect(dueHourThreshold(start, deadline, at(42), [24, 6])).toBe(6);
  });
  it("sends only the nearest one when the job ran late", () => {
    expect(dueHourThreshold(start, deadline, at(47), [24, 6])).toBe(6);
  });
  it("is null once the deadline has passed", () => {
    expect(dueHourThreshold(start, deadline, at(48), [24, 6])).toBeNull();
  });
  it("skips thresholds larger than the whole window", () => {
    const short = at(4); // 4h payment window, 6h reminder
    expect(dueHourThreshold(start, short, at(1), [6])).toBeNull();
    expect(dueHourThreshold(start, at(24), at(18), [6])).toBe(6);
  });
});

describe("dueDayThreshold", () => {
  it("customer: 7 days, then 1 day", () => {
    expect(dueDayThreshold(8, [7, 1])).toBeNull();
    expect(dueDayThreshold(7, [7, 1])).toBe(7);
    expect(dueDayThreshold(3, [7, 1])).toBe(7);
    expect(dueDayThreshold(1, [7, 1])).toBe(1);
    expect(dueDayThreshold(0, [7, 1])).toBe(1);
    expect(dueDayThreshold(-1, [7, 1])).toBeNull();
  });
  it("no thresholds, no reminders", () => {
    expect(dueDayThreshold(1, [])).toBeNull();
  });
});

describe("helpers", () => {
  it("rounds hours left up", () => {
    expect(hoursLeft(at(6), at(0.5))).toBe(6);
    expect(hoursLeft(at(6), at(5.99))).toBe(1);
  });
  it("builds distinct keys per booking, threshold and audience", () => {
    expect(reminderKey("EVENT_REMINDER", "b1", 7)).toBe("EVENT_REMINDER:b1:customer:7");
    expect(reminderKey("EVENT_REMINDER", "b1", 1, "hall")).toBe("EVENT_REMINDER:b1:hall:1");
    expect(reminderKey("BALANCE_DUE", "b1", null)).toBe("BALANCE_DUE:b1:customer:once");
  });
  it("parses admin threshold lists (Latin or Arabic commas)", () => {
    expect(parseThresholdList("1, 7")).toEqual([7, 1]);
    expect(parseThresholdList("24،6")).toEqual([24, 6]);
    expect(parseThresholdList("")).toEqual([]);
    expect(parseThresholdList("6, 6")).toEqual([6]);
    expect(parseThresholdList("1.5")).toBeNull();
    expect(parseThresholdList("-1")).toBeNull();
    expect(parseThresholdList("abc")).toBeNull();
  });
});
