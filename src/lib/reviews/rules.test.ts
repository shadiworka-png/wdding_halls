import { describe, expect, it } from "vitest";
import {
  isPublicReview,
  parseSubRatings,
  reviewEligibility,
  reviewerDisplayName,
  roundRating,
  summarizeRatings,
} from "./rules";

const base = {
  status: "COMPLETED",
  eventDate: "2027-01-10",
  today: "2027-01-12",
  hasReview: false,
  windowDays: 90,
};

describe("reviewEligibility (C-12)", () => {
  it("allows the customer of a completed booking within the window", () => {
    expect(reviewEligibility(base)).toEqual({ ok: true, daysLeft: 88 });
  });

  it.each([
    "AWAITING_PAYMENT",
    "AWAITING_HALL_CONFIRMATION",
    "CONFIRMED",
    "CANCELLED",
    "REJECTED",
    "EXPIRED",
  ])("refuses a %s booking", (status) => {
    expect(reviewEligibility({ ...base, status })).toEqual({ ok: false, reason: "notCompleted" });
  });

  it("allows one review per booking", () => {
    expect(reviewEligibility({ ...base, hasReview: true })).toEqual({
      ok: false,
      reason: "alreadyReviewed",
    });
  });

  it("closes the window after the configured number of days (inclusive)", () => {
    expect(reviewEligibility({ ...base, today: "2027-04-10" })).toEqual({ ok: true, daysLeft: 0 });
    expect(reviewEligibility({ ...base, today: "2027-04-11" })).toEqual({
      ok: false,
      reason: "reviewWindowClosed",
    });
  });
});

describe("review visibility (A-08)", () => {
  it("flagged reviews stay public until the admin decides; hidden ones are not", () => {
    expect(isPublicReview("VISIBLE")).toBe(true);
    expect(isPublicReview("FLAGGED")).toBe(true);
    expect(isPublicReview("HIDDEN")).toBe(false);
  });
});

describe("parseSubRatings", () => {
  it("keeps known aspects rated 1-5 only", () => {
    expect(
      parseSubRatings({ cleanliness: 5, service: 0, value: 3.5, location: 4, extra: 5 }),
    ).toEqual({ cleanliness: 5, location: 4 });
    expect(parseSubRatings(null)).toEqual({});
    expect(parseSubRatings([1, 2])).toEqual({});
  });
});

describe("summarizeRatings", () => {
  it("averages, counts and distributes the public reviews", () => {
    const s = summarizeRatings([
      { rating: 5, subRatings: { cleanliness: 5, service: 4 } },
      { rating: 4, subRatings: { cleanliness: 4 } },
      { rating: 2, subRatings: {} },
    ]);
    expect(s.count).toBe(3);
    expect(roundRating(s.average)).toBe(3.7);
    expect(s.distribution).toEqual([0, 1, 0, 1, 1]);
    expect(s.aspects).toEqual({ cleanliness: 4.5, service: 4 });
  });

  it("is empty with no reviews", () => {
    expect(summarizeRatings([])).toEqual({
      count: 0,
      average: 0,
      distribution: [0, 0, 0, 0, 0],
      aspects: {},
    });
  });
});

describe("reviewerDisplayName (privacy)", () => {
  it("shows the first name only", () => {
    expect(reviewerDisplayName("  سارة محمد العتيبي ")).toBe("سارة");
  });
});
