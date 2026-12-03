import { describe, expect, it } from "vitest";
import { formatIban, isValidIban, maskIban, normalizeIban } from "./iban";

describe("IBAN", () => {
  it("accepts registry examples with or without spaces", () => {
    expect(isValidIban("SA03 8000 0000 6080 1016 7519")).toBe(true);
    expect(isValidIban("sa0380000000608010167519")).toBe(true);
    expect(isValidIban("AE070331234567890123456")).toBe(true);
    expect(isValidIban("GB82 WEST 1234 5698 7654 32")).toBe(true);
  });

  it("rejects a wrong check digit or format", () => {
    expect(isValidIban("SA0480000000608010167519")).toBe(false);
    expect(isValidIban("SA03")).toBe(false);
    expect(isValidIban("1234567890")).toBe(false);
    expect(isValidIban("")).toBe(false);
  });

  it("reads Arabic-Indic digits", () => {
    expect(normalizeIban("SA٠٣٨٠٠٠٠٠٠٠٦٠٨٠١٠١٦٧٥١٩")).toBe("SA0380000000608010167519");
  });

  it("formats in groups of four and masks all but the last four", () => {
    expect(formatIban("SA0380000000608010167519")).toBe("SA03 8000 0000 6080 1016 7519");
    expect(maskIban("SA0380000000608010167519")).toBe("•••• 7519");
  });
});
