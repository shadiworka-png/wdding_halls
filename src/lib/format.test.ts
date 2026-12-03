import { describe, expect, it } from "vitest";
import { formatHijri, formatMoney } from "./format";

describe("format", () => {
  it("formats minor units in the configured currency", () => {
    const s = formatMoney(2_800_000, "SAR");
    expect(s).toContain("28,000");
    expect(s).toMatch(/ر\.س/);
    expect(formatMoney(12_345, "SAR")).toContain("123.45");
  });

  it("can use Arabic-Indic digits", () => {
    expect(formatMoney(100_000, "SAR", "arab")).toContain("١٬٠٠٠");
  });

  it("renders a Hijri date", () => {
    expect(formatHijri(new Date("2026-12-02T12:00:00Z"))).toMatch(/هـ/);
  });
});
