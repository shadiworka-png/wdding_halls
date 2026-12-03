/**
 * Which application steps are complete. Pure; used to enable "submit for
 * review" in the UI and re-checked on the server before SUBMIT.
 */
export const HALL_STEPS = [
  "basics",
  "location",
  "capacity",
  "prices",
  "facilities",
  "photos",
  "documents",
] as const;
export type HallStep = (typeof HALL_STEPS)[number];

export const REQUIRED_DOCUMENT_KINDS = ["COMMERCIAL_REGISTRATION", "LICENCE"] as const;

export type CompletenessInput = {
  name: string;
  description: string;
  city: string;
  area: string;
  lat: number | null;
  lng: number | null;
  capacityMin: number;
  capacityMax: number;
  priceCount: number;
  photoCount: number;
  documentKinds: string[];
};

export function stepComplete(
  step: HallStep,
  h: CompletenessInput,
  rules: { minHallPhotos: number },
): boolean {
  switch (step) {
    case "basics":
      return h.name.trim().length > 0 && h.description.trim().length > 0;
    case "location":
      return h.city !== "" && h.area !== "" && h.lat !== null && h.lng !== null;
    case "capacity":
      return h.capacityMin > 0 && h.capacityMax >= h.capacityMin;
    case "prices":
      return h.priceCount > 0;
    case "facilities":
      return true; // optional
    case "photos":
      return h.photoCount >= rules.minHallPhotos;
    case "documents":
      return REQUIRED_DOCUMENT_KINDS.every((k) => h.documentKinds.includes(k));
  }
}

export function missingSteps(h: CompletenessInput, rules: { minHallPhotos: number }): HallStep[] {
  return HALL_STEPS.filter((s) => !stepComplete(s, h, rules));
}
