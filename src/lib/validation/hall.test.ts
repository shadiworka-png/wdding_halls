import { describe, expect, it } from "vitest";
import {
  adminDecisionSchema,
  basicsSchema,
  capacitySchema,
  locationSchema,
  pendingDecisionSchema,
  pricesSchema,
  riyalsToMinor,
} from "./hall";

const firstError = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
  r.success ? null : r.error!.issues[0]!.message;

describe("hall validation", () => {
  it("validates basics", () => {
    expect(
      basicsSchema.safeParse({ name: "قاعة", type: "MIXED", description: "x".repeat(30) }).success,
    ).toBe(true);
    expect(
      firstError(basicsSchema.safeParse({ name: "ق", type: "MIXED", description: "x".repeat(30) })),
    ).toBe("hallNameTooShort");
    expect(
      firstError(basicsSchema.safeParse({ name: "قاعة", type: "X", description: "x".repeat(30) })),
    ).toBe("required");
    expect(
      firstError(basicsSchema.safeParse({ name: "قاعة", type: "MEN", description: "قصير" })),
    ).toBe("descriptionTooShort");
  });

  it("requires a valid location", () => {
    expect(
      locationSchema.parse({ city: "الرياض", area: "الملقا", lat: "24.81", lng: " 46.61 " }),
    ).toEqual({
      city: "الرياض",
      area: "الملقا",
      lat: 24.81,
      lng: 46.61,
    });
    expect(
      firstError(locationSchema.safeParse({ city: "الرياض", area: "الملقا", lat: "", lng: "" })),
    ).toBe("locationRequired");
    expect(
      firstError(
        locationSchema.safeParse({ city: "الرياض", area: "الملقا", lat: "200", lng: "1" }),
      ),
    ).toBe("invalidCoordinate");
  });

  it("checks the capacity range", () => {
    expect(capacitySchema.parse({ capacityMin: "100", capacityMax: "300" })).toEqual({
      capacityMin: 100,
      capacityMax: 300,
    });
    expect(firstError(capacitySchema.safeParse({ capacityMin: 300, capacityMax: 100 }))).toBe(
      "capacityRange",
    );
    expect(firstError(capacitySchema.safeParse({ capacityMin: 0, capacityMax: 100 }))).toBe(
      "invalidNumber",
    );
    expect(firstError(capacitySchema.safeParse({ capacityMin: 1.5, capacityMax: 100 }))).toBe(
      "invalidNumber",
    );
  });

  it("converts prices to integer minor units without floats", () => {
    expect(riyalsToMinor.parse("28000")).toBe(2_800_000);
    expect(riyalsToMinor.parse("19.99")).toBe(1999);
    expect(riyalsToMinor.parse("0.1")).toBe(10);
    expect(riyalsToMinor.parse("٢٥٠٠")).toBe(250_000);
    expect(riyalsToMinor.parse("")).toBeNull();
    for (const bad of ["-5", "0", "1.234", "abc", "1e5"])
      expect(riyalsToMinor.safeParse(bad).success).toBe(false);
  });

  it("turns the price grid into rows and needs at least one", () => {
    expect(
      pricesSchema.parse({
        EVENING_WEEKDAY: "1000",
        FULL_DAY_SEASON: "2500.5",
        MORNING_WEEKEND: "",
      }),
    ).toEqual([
      { period: "EVENING", dayType: "WEEKDAY", price: 100_000 },
      { period: "FULL_DAY", dayType: "SEASON", price: 250_050 },
    ]);
    expect(firstError(pricesSchema.safeParse({}))).toBe("pricesRequired");
  });

  it("requires a note for reject, request changes and suspend", () => {
    for (const action of ["REJECT", "REQUEST_CHANGES", "SUSPEND"])
      expect(firstError(adminDecisionSchema.safeParse({ hallId: "h", action, note: " " }))).toBe(
        "noteRequired",
      );
    for (const action of ["APPROVE", "HIDE", "REACTIVATE"])
      expect(adminDecisionSchema.safeParse({ hallId: "h", action }).success).toBe(true);
    expect(adminDecisionSchema.safeParse({ hallId: "h", action: "EDIT" }).success).toBe(false);
    expect(firstError(pendingDecisionSchema.safeParse({ hallId: "h", approve: false }))).toBe(
      "noteRequired",
    );
    expect(pendingDecisionSchema.safeParse({ hallId: "h", approve: true }).success).toBe(true);
  });
});
