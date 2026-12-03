import { describe, expect, it } from "vitest";
import { csvCell, minorToDecimal, toCsv } from "./csv";

describe("csv", () => {
  it("quotes commas, quotes and new lines", () => {
    expect(csvCell("قاعة، الرياض")).toBe("قاعة، الرياض");
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("a\nb")).toBe('"a\nb"');
    expect(csvCell(null)).toBe("");
    expect(csvCell(12)).toBe("12");
  });

  it("neutralises spreadsheet formulas in text", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("@x")).toBe("'@x");
  });

  it("starts with a byte-order mark and uses CRLF", () => {
    expect(
      toCsv([
        ["a", 1],
        ["b", 2],
      ]),
    ).toBe("﻿a,1\r\nb,2\r\n");
  });

  it("formats minor units as plain decimals", () => {
    expect(minorToDecimal(123456)).toBe("1234.56");
    expect(minorToDecimal(5)).toBe("0.05");
    expect(minorToDecimal(0)).toBe("0.00");
  });
});
