import { describe, expect, it } from "vitest";
import { missingSteps, type CompletenessInput } from "./completeness";

const complete: CompletenessInput = {
  name: "قاعة",
  description: "وصف",
  city: "الرياض",
  area: "الملقا",
  lat: 24.8,
  lng: 46.6,
  capacityMin: 100,
  capacityMax: 200,
  priceCount: 1,
  photoCount: 3,
  documentKinds: ["COMMERCIAL_REGISTRATION", "LICENCE"],
};
const rules = { minHallPhotos: 3 };

describe("application completeness", () => {
  it("is complete with everything filled (facilities optional)", () => {
    expect(missingSteps(complete, rules)).toEqual([]);
  });

  it("reports each missing step", () => {
    expect(
      missingSteps(
        {
          ...complete,
          city: "",
          capacityMin: 0,
          priceCount: 0,
          photoCount: 2,
          documentKinds: ["LICENCE"],
        },
        rules,
      ),
    ).toEqual(["location", "capacity", "prices", "photos", "documents"]);
  });

  it("needs coordinates and a sane capacity range", () => {
    expect(missingSteps({ ...complete, lat: null }, rules)).toEqual(["location"]);
    expect(missingSteps({ ...complete, capacityMax: 50 }, rules)).toEqual(["capacity"]);
  });

  it("follows the min photos setting", () => {
    expect(missingSteps({ ...complete, photoCount: 1 }, { minHallPhotos: 1 })).toEqual([]);
  });
});
