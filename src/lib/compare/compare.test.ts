import { describe, expect, it } from "vitest";
import { MAX_COMPARE, compareHref, parseCompareParam, toggleCompare } from "./compare";

describe("compare list (C-11)", () => {
  it("parses unique valid slugs, at most three", () => {
    expect(parseCompareParam("a,b,a,,c,d")).toEqual(["a", "b", "c"]);
    expect(parseCompareParam(["a", "b"])).toEqual(["a", "b"]);
    expect(parseCompareParam("../x,ok,<script>")).toEqual(["ok"]);
    expect(parseCompareParam(undefined)).toEqual([]);
  });

  it("round-trips Arabic slugs through the URL", () => {
    const slugs = ["قاعة-اللؤلؤة", "qasr-1"];
    const query = compareHref(slugs).split("?halls=")[1]!;
    expect(parseCompareParam(query)).toEqual(slugs);
  });

  it("adds, removes, and refuses a fourth hall", () => {
    let r = toggleCompare([], "a");
    expect(r).toEqual({ list: ["a"], full: false });
    r = toggleCompare(["a", "b", "c"], "d");
    expect(r).toEqual({ list: ["a", "b", "c"], full: true });
    r = toggleCompare(["a", "b", "c"], "b");
    expect(r).toEqual({ list: ["a", "c"], full: false });
    expect(MAX_COMPARE).toBe(3);
  });
});
