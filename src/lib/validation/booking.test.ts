import { describe, expect, it } from "vitest";
import { bookingRequestSchema, rejectBookingSchema } from "./booking";

describe("bookingRequestSchema", () => {
  const ok = { hallId: "h1", date: "2031-02-03", period: "EVENING", guests: "250" };

  it("parses a request, coerces guests and normalises optional fields", () => {
    expect(
      bookingRequestSchema.parse({ ...ok, packageId: "", serviceIds: ["a", "a", "b"] }),
    ).toEqual({
      ...ok,
      guests: 250,
      packageId: null,
      serviceIds: ["a", "b"],
    });
  });

  it("rejects bad dates, periods and guest counts", () => {
    expect(bookingRequestSchema.safeParse({ ...ok, date: "2031-02-30" }).success).toBe(false);
    expect(bookingRequestSchema.safeParse({ ...ok, period: "NIGHT" }).success).toBe(false);
    expect(bookingRequestSchema.safeParse({ ...ok, guests: "0" }).success).toBe(false);
    expect(bookingRequestSchema.safeParse({ ...ok, guests: "12.5" }).success).toBe(false);
  });
});

describe("rejectBookingSchema", () => {
  it("requires a reason", () => {
    expect(rejectBookingSchema.safeParse({ bookingId: "b", reason: " " }).success).toBe(false);
    expect(rejectBookingSchema.safeParse({ bookingId: "b", reason: "صيانة طارئة" }).success).toBe(
      true,
    );
  });
});
