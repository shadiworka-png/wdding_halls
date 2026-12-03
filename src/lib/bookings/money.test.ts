import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/server/settings/defaults";
import {
  cancellationQuote,
  computeQuote,
  percentOf,
  splitCommission,
  tierRefundPercent,
} from "./money";

const tiers = DEFAULT_SETTINGS.cancellationTiers;

describe("computeQuote", () => {
  it("itemises hall, package and services; deposit 25% by default", () => {
    const q = computeQuote({
      hallPrice: 2_000_000,
      packagePrice: 500_000,
      services: [
        { id: "a", name: "Catering", priceType: "PER_GUEST", price: 8_000 },
        { id: "b", name: "Photo", priceType: "FLAT", price: 150_000 },
      ],
      guests: 200,
      depositPercent: 25,
    });
    expect(q.services).toEqual([
      { serviceId: "a", name: "Catering", quantity: 200, unitPrice: 8_000, lineTotal: 1_600_000 },
      { serviceId: "b", name: "Photo", quantity: 1, unitPrice: 150_000, lineTotal: 150_000 },
    ]);
    expect(q.servicesTotal).toBe(1_750_000);
    expect(q.total).toBe(4_250_000);
    expect(q.depositAmount).toBe(1_062_500);
    expect(q.balanceAmount).toBe(3_187_500);
  });

  it("rounds the deposit to a whole halala and keeps deposit + balance = total", () => {
    const q = computeQuote({ hallPrice: 333_333, services: [], guests: 10, depositPercent: 25 });
    expect(q.depositAmount).toBe(83_333);
    expect(q.depositAmount + q.balanceAmount).toBe(q.total);
    expect(Number.isInteger(q.depositAmount)).toBe(true);
  });

  it("uses the configured deposit percent", () => {
    expect(
      computeQuote({ hallPrice: 1_000_000, services: [], guests: 1, depositPercent: 30 })
        .depositAmount,
    ).toBe(300_000);
    expect(
      computeQuote({ hallPrice: 1_000_000, services: [], guests: 1, depositPercent: 100 })
        .balanceAmount,
    ).toBe(0);
  });

  it("refuses non-integer money", () => {
    expect(() => percentOf(10.5, 25)).toThrow();
  });
});

describe("refund tiers", () => {
  it("≥30 days 100%, 15–29 days 50%, <15 days 0%", () => {
    expect(tierRefundPercent(tiers, 45)).toBe(100);
    expect(tierRefundPercent(tiers, 30)).toBe(100);
    expect(tierRefundPercent(tiers, 29)).toBe(50);
    expect(tierRefundPercent(tiers, 15)).toBe(50);
    expect(tierRefundPercent(tiers, 14)).toBe(0);
    expect(tierRefundPercent(tiers, 0)).toBe(0);
  });

  it("reads tiers in any order", () => {
    expect(tierRefundPercent([...tiers].reverse(), 20)).toBe(50);
  });
});

describe("cancellationQuote", () => {
  const base = { depositAmount: 1_000_000, tiers, hallOrPlatformPercent: 100 };

  it("customer cancelling a confirmed booking follows the tiers", () => {
    const at = (daysBefore: number) =>
      cancellationQuote({ ...base, status: "CONFIRMED", by: "CUSTOMER", daysBefore });
    expect(at(40)).toEqual({
      allowed: true,
      refundPercent: 100,
      refundAmount: 1_000_000,
      retainedAmount: 0,
    });
    expect(at(20)).toEqual({
      allowed: true,
      refundPercent: 50,
      refundAmount: 500_000,
      retainedAmount: 500_000,
    });
    expect(at(3)).toEqual({
      allowed: true,
      refundPercent: 0,
      refundAmount: 0,
      retainedAmount: 1_000_000,
    });
  });

  it("before the hall confirms, the customer gets 100%", () => {
    expect(
      cancellationQuote({
        ...base,
        status: "AWAITING_HALL_CONFIRMATION",
        by: "CUSTOMER",
        daysBefore: 2,
      }),
    ).toMatchObject({ allowed: true, refundAmount: 1_000_000 });
  });

  it("before payment nothing moves", () => {
    expect(
      cancellationQuote({ ...base, status: "AWAITING_PAYMENT", by: "CUSTOMER", daysBefore: 2 }),
    ).toMatchObject({ allowed: true, refundAmount: 0, retainedAmount: 0 });
  });

  it("hall or platform cancelling refunds 100% at any time", () => {
    for (const by of ["HALL", "PLATFORM"] as const)
      expect(cancellationQuote({ ...base, status: "CONFIRMED", by, daysBefore: 1 })).toMatchObject({
        allowed: true,
        refundPercent: 100,
        refundAmount: 1_000_000,
      });
  });

  it("the hall cannot cancel before confirming (it rejects instead)", () => {
    expect(
      cancellationQuote({
        ...base,
        status: "AWAITING_HALL_CONFIRMATION",
        by: "HALL",
        daysBefore: 9,
      }).allowed,
    ).toBe(false);
  });

  it("terminal bookings and past events cannot be cancelled", () => {
    for (const status of ["CANCELLED", "EXPIRED", "REJECTED", "COMPLETED"] as const)
      expect(cancellationQuote({ ...base, status, by: "PLATFORM", daysBefore: 9 }).allowed).toBe(
        false,
      );
    expect(
      cancellationQuote({ ...base, status: "CONFIRMED", by: "CUSTOMER", daysBefore: -1 }),
    ).toEqual({
      allowed: false,
      reason: "eventPassed",
    });
  });
});

describe("splitCommission", () => {
  it("takes the commission percent and gives the rest to the hall", () => {
    expect(splitCommission(1_000_000, 10)).toEqual({ commission: 100_000, hallShare: 900_000 });
    expect(splitCommission(333, 10)).toEqual({ commission: 33, hallShare: 300 });
  });
});
