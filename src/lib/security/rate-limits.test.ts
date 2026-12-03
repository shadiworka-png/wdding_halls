import { describe, expect, it } from "vitest";
import { RATE_LIMITS, clientIpFrom, identifierKey } from "./rate-limits";

const headers = (h: Record<string, string>) => (name: string) => h[name] ?? null;

describe("clientIpFrom", () => {
  it("takes the first X-Forwarded-For entry", () => {
    expect(clientIpFrom(headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }))).toBe(
      "203.0.113.7",
    );
  });
  it("falls back to X-Real-IP, then 'unknown'", () => {
    expect(clientIpFrom(headers({ "x-real-ip": "2001:db8::1" }))).toBe("2001:db8::1");
    expect(clientIpFrom(headers({}))).toBe("unknown");
  });
  it("strips characters that do not belong in an address", () => {
    expect(clientIpFrom(headers({ "x-forwarded-for": "1.2.3.4<script>" }))).toBe("1.2.3.4script");
    expect(clientIpFrom(headers({ "x-forwarded-for": "9".repeat(200) })).length).toBe(64);
  });
});

describe("identifierKey", () => {
  it("ignores case and spaces", () => {
    expect(identifierKey(" Customer1@Munasaba.TEST ")).toBe("customer1@munasaba.test");
    expect(identifierKey("+966 500 000 204")).toBe("+966500000204");
  });
});

describe("RATE_LIMITS", () => {
  it("has positive limits and windows", () => {
    for (const rule of Object.values(RATE_LIMITS)) {
      expect(rule.limit).toBeGreaterThan(0);
      expect(rule.windowSeconds).toBeGreaterThan(0);
    }
  });
  it("lets one identifier try fewer times than one IP", () => {
    expect(RATE_LIMITS.signInPerIdentifier.limit).toBeLessThan(RATE_LIMITS.signInPerIp.limit);
  });
});
