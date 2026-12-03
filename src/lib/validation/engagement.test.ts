import { describe, expect, it } from "vitest";
import {
  messageSchema,
  reviewModerationSchema,
  reviewSchema,
  rescheduleDecisionSchema,
  rescheduleRequestSchema,
} from "./engagement";

const subs = { cleanliness: 5, service: 4, value: 3, location: 5 };

describe("reviewSchema", () => {
  it("accepts stars as strings (FormData) and an empty comment", () => {
    const r = reviewSchema.parse({
      bookingId: "b1",
      rating: "5",
      subRatings: { cleanliness: "5", service: "4", value: "3", location: "5" },
    });
    expect(r).toMatchObject({ rating: 5, subRatings: subs, comment: "" });
  });

  it("requires every star rating between 1 and 5", () => {
    const bad = reviewSchema.safeParse({
      bookingId: "b1",
      rating: 0,
      subRatings: { ...subs, value: 6 },
    });
    expect(bad.success).toBe(false);
    const paths = bad.error!.issues.map((i) => i.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["rating", "subRatings.value"]));
  });

  it("refuses a too-short comment", () => {
    const r = reviewSchema.safeParse({
      bookingId: "b1",
      rating: 4,
      subRatings: subs,
      comment: "جيد",
    });
    expect(r.success).toBe(false);
    expect(r.error!.issues[0]!.message).toBe("commentTooShort");
  });
});

describe("reviewModerationSchema", () => {
  it("needs a reason to hide, not to restore or dismiss", () => {
    expect(reviewModerationSchema.safeParse({ reviewId: "r", action: "hide" }).success).toBe(false);
    expect(
      reviewModerationSchema.safeParse({ reviewId: "r", action: "hide", reason: "ألفاظ مسيئة" })
        .success,
    ).toBe(true);
    expect(reviewModerationSchema.safeParse({ reviewId: "r", action: "restore" }).success).toBe(
      true,
    );
    expect(reviewModerationSchema.safeParse({ reviewId: "r", action: "dismissFlag" }).success).toBe(
      true,
    );
  });
});

describe("messageSchema", () => {
  it("trims and limits the body", () => {
    expect(messageSchema.safeParse({ bookingId: "b", body: "   " }).success).toBe(false);
    expect(messageSchema.safeParse({ bookingId: "b", body: "x".repeat(1001) }).success).toBe(false);
    expect(messageSchema.parse({ bookingId: "b", body: " مرحبا " }).body).toBe("مرحبا");
  });
});

describe("reschedule schemas", () => {
  it("validates the new slot", () => {
    expect(
      rescheduleRequestSchema.safeParse({ bookingId: "b", date: "2027-02-30", period: "EVENING" })
        .success,
    ).toBe(false);
    expect(
      rescheduleRequestSchema.parse({ bookingId: "b", date: "2027-02-10", period: "MORNING" }),
    ).toMatchObject({ note: null });
  });

  it("needs a reason to decline", () => {
    expect(
      rescheduleDecisionSchema.safeParse({ requestId: "r", decision: "DECLINE" }).success,
    ).toBe(false);
    expect(
      rescheduleDecisionSchema.safeParse({ requestId: "r", decision: "APPROVE" }).success,
    ).toBe(true);
  });
});
