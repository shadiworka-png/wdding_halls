import { describe, expect, it } from "vitest";
import {
  blockSlotSchema,
  bookingFilterSchema,
  packageSchema,
  serviceSchema,
  staffInviteSchema,
} from "./hall-dashboard";

describe("blockSlotSchema", () => {
  it("accepts a date and period, reason optional", () => {
    expect(blockSlotSchema.parse({ hallId: "h", date: "2027-01-05", period: "EVENING" })).toEqual({
      hallId: "h",
      date: "2027-01-05",
      period: "EVENING",
      reason: "",
    });
  });
  it("refuses impossible dates and unknown periods", () => {
    expect(
      blockSlotSchema.safeParse({ hallId: "h", date: "2027-02-30", period: "EVENING" }).success,
    ).toBe(false);
    expect(
      blockSlotSchema.safeParse({ hallId: "h", date: "2027-02-01", period: "NIGHT" }).success,
    ).toBe(false);
  });
});

describe("packageSchema", () => {
  it("converts the price to minor units and splits included items by line", () => {
    const p = packageSchema.parse({
      hallId: "h",
      name: "الذهبية",
      price: "12000.5",
      maxGuests: "",
      includedItems: "كوشة\n\n عشاء \n",
    });
    expect(p).toMatchObject({
      packageId: null,
      price: 1_200_050,
      maxGuests: null,
      includedItems: ["كوشة", "عشاء"],
    });
  });
  it("requires a price and a valid guest cap", () => {
    expect(packageSchema.safeParse({ hallId: "h", name: "أساسية", price: "" }).success).toBe(false);
    expect(
      packageSchema.safeParse({ hallId: "h", name: "أساسية", price: "10", maxGuests: "0" }).success,
    ).toBe(false);
    expect(
      packageSchema.safeParse({ hallId: "h", name: "أساسية", price: "١٠٠", maxGuests: 50 }).success,
    ).toBe(true);
  });
});

describe("serviceSchema", () => {
  it("accepts flat and per-guest prices", () => {
    expect(
      serviceSchema.parse({ hallId: "h", name: "تصوير", priceType: "FLAT", price: "3500" }).price,
    ).toBe(350_000);
    expect(
      serviceSchema.safeParse({ hallId: "h", name: "تصوير", priceType: "HOURLY", price: "1" })
        .success,
    ).toBe(false);
  });
});

describe("staffInviteSchema", () => {
  it("normalises the phone and needs at least one hall", () => {
    const s = staffInviteSchema.parse({
      name: "موظف الاستقبال",
      phone: "0096650 000 0301",
      hallIds: ["h1", "h1"],
    });
    expect(s).toEqual({
      name: "موظف الاستقبال",
      phone: "+966500000301",
      hallIds: ["h1"],
      canBlockDates: false,
    });
    const bad = staffInviteSchema.safeParse({ name: "موظف", phone: "+966500000301", hallIds: [] });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues[0]?.message).toBe("hallRequired");
  });
});

describe("bookingFilterSchema", () => {
  it("defaults to upcoming and drops bad values", () => {
    expect(bookingFilterSchema.parse({})).toEqual({
      filter: "upcoming",
      hall: undefined,
      from: undefined,
      to: undefined,
    });
    expect(
      bookingFilterSchema.parse({ filter: "nope", from: "2027-13-01", to: "2027-01-31" }),
    ).toEqual({ filter: "upcoming", hall: undefined, from: undefined, to: "2027-01-31" });
    expect(bookingFilterSchema.parse({ filter: "CONFIRMED" }).filter).toBe("CONFIRMED");
  });
});
