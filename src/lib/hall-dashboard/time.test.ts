import { describe, expect, it } from "vitest";
import { timeLeft } from "./time";

describe("timeLeft", () => {
  const now = new Date("2027-01-01T10:00:00Z");
  it("splits the remaining time into hours and minutes", () => {
    expect(timeLeft(new Date("2027-01-03T09:30:00Z"), now)).toEqual({ h: 47, m: 30 });
    expect(timeLeft(new Date("2027-01-01T10:00:20Z"), now)).toEqual({ h: 0, m: 1 });
  });
  it("is null once the deadline has passed", () => {
    expect(timeLeft(now, now)).toBeNull();
    expect(timeLeft(new Date("2027-01-01T09:00:00Z"), now)).toBeNull();
  });
});
