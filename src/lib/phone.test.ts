import { describe, expect, it } from "vitest";
import { normalizePhone, toWesternDigits } from "./phone";

describe("phone", () => {
  it("converts Arabic-Indic digits", () => {
    expect(toWesternDigits("٠٥٠١٢٣٤٥٦٧")).toBe("0501234567");
    expect(toWesternDigits("۰۵۰")).toBe("050");
  });

  it("normalises common formats", () => {
    expect(normalizePhone(" 050 123 4567 ")).toBe("0501234567");
    expect(normalizePhone("+966-50-123-4567")).toBe("+966501234567");
    expect(normalizePhone("00966501234567")).toBe("+966501234567");
    expect(normalizePhone("٠٥٠١٢٣٤٥٦٧")).toBe("0501234567");
  });

  it("rejects non-phones", () => {
    expect(normalizePhone("abc")).toBeNull();
    expect(normalizePhone("123")).toBeNull();
    expect(normalizePhone("user@example.com")).toBeNull();
  });
});
