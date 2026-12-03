import { describe, expect, it } from "vitest";
import { parsePending, planHallEdit, withPending, type HallContent } from "./edit-rules";

const live: HallContent = {
  name: "قاعة الاختبار",
  type: "MIXED",
  description: "وصف قديم للقاعة",
  policies: "",
  city: "الرياض",
  area: "الملقا",
  lat: 24.8,
  lng: 46.6,
  capacityMin: 100,
  capacityMax: 500,
  amenities: ["مواقف سيارات"],
};
const now = new Date("2026-12-03T10:00:00Z");

describe("sensitive-field re-review rule", () => {
  it("applies every edit at once before approval", () => {
    for (const status of ["DRAFT", "NEEDS_CHANGES"] as const) {
      const plan = planHallEdit(status, live, { name: "اسم جديد", capacityMax: 900 }, null, now);
      expect(plan).toEqual({
        apply: { name: "اسم جديد", capacityMax: 900 },
        pending: null,
        needsReview: false,
      });
    }
  });

  it("holds name, location and capacity for review after approval", () => {
    for (const status of ["APPROVED", "SUSPENDED", "HIDDEN"] as const) {
      const plan = planHallEdit(
        status,
        live,
        { name: "اسم جديد", city: "جدة", area: "الروضة", capacityMin: 50 },
        null,
        now,
      );
      expect(plan.apply).toEqual({});
      expect(plan.needsReview).toBe(true);
      expect(plan.pending?.fields).toEqual({
        name: "اسم جديد",
        city: "جدة",
        area: "الروضة",
        capacityMin: 50,
      });
    }
  });

  it("lets description, policies, type and facilities go live at once after approval", () => {
    const patch = {
      description: "وصف جديد",
      policies: "سياسة",
      amenities: ["كوشة"],
      type: "WOMEN" as const,
    };
    const plan = planHallEdit("APPROVED", live, patch, null, now);
    expect(plan).toEqual({ apply: patch, pending: null, needsReview: false });
  });

  it("splits a mixed edit", () => {
    const plan = planHallEdit(
      "APPROVED",
      live,
      { name: "اسم جديد", description: "وصف جديد" },
      null,
      now,
    );
    expect(plan.apply).toEqual({ description: "وصف جديد" });
    expect(plan.pending?.fields).toEqual({ name: "اسم جديد" });
  });

  it("ignores sensitive values equal to the live ones", () => {
    const plan = planHallEdit("APPROVED", live, { name: live.name, lat: live.lat }, null, now);
    expect(plan).toEqual({ apply: {}, pending: null, needsReview: false });
  });

  it("merges with existing pending changes and drops a field set back to its live value", () => {
    const existing = {
      fields: { name: "اسم مقترح", capacityMax: 800 },
      documentIds: ["doc1"],
      requestedAt: "x",
    };
    const plan = planHallEdit(
      "APPROVED",
      live,
      { name: live.name, capacityMin: 80 },
      existing,
      now,
    );
    expect(plan.pending).toEqual({
      fields: { capacityMax: 800, capacityMin: 80 },
      documentIds: ["doc1"],
      requestedAt: now.toISOString(),
    });
    expect(existing.fields).toEqual({ name: "اسم مقترح", capacityMax: 800 }); // not mutated
  });

  it("clears pending when everything is set back", () => {
    const existing = { fields: { name: "اسم مقترح" }, documentIds: [], requestedAt: "x" };
    const plan = planHallEdit("APPROVED", live, { name: live.name }, existing, now);
    expect(plan.pending).toBeNull();
    expect(plan.needsReview).toBe(false);
  });

  it("previews the hall with pending values", () => {
    expect(
      withPending(live, { fields: { name: "ب" }, documentIds: [], requestedAt: "" }).name,
    ).toBe("ب");
    expect(withPending(live, null)).toBe(live);
  });

  it("parses the JSON column defensively", () => {
    expect(parsePending(null)).toBeNull();
    expect(parsePending("x")).toBeNull();
    expect(parsePending({ fields: {}, documentIds: [] })).toBeNull();
    expect(parsePending({ fields: { name: "ب" } })?.documentIds).toEqual([]);
  });
});
