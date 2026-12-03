import { describe, expect, it } from "vitest";
import { bookingFinance, canRecordBalance, summarizeFinances, type FinanceTxn } from "./finance";

const ok = (type: FinanceTxn["type"], amount: number): FinanceTxn => ({
  type,
  status: "SUCCEEDED",
  amount,
});
const base = {
  status: "CONFIRMED" as const,
  total: 1_000_000,
  balanceAmount: 750_000,
  balancePaidAt: null,
  commissionPercent: 10,
};

const booking = base;

describe("bookingFinance", () => {
  it("takes commission on the booking total out of the held deposit", () => {
    const f = bookingFinance(booking, [ok("DEPOSIT", 250_000)], "AFTER_EVENT");
    expect(f).toMatchObject({
      depositPaid: 250_000,
      refunded: 0,
      retained: 250_000,
      commission: 100_000,
      hallShare: 150_000,
      heldByPlatform: 250_000,
      payoutState: "HELD",
      payoutOutstanding: 150_000,
      balanceState: "DUE",
      balanceAmount: 750_000,
    });
  });

  it("ignores pending and failed transactions", () => {
    const f = bookingFinance(
      booking,
      [
        { type: "DEPOSIT", status: "FAILED", amount: 250_000 },
        { type: "DEPOSIT", status: "PENDING", amount: 250_000 },
      ],
      "AFTER_EVENT",
    );
    expect(f.depositPaid).toBe(0);
    expect(f.payoutState).toBe("NONE");
  });

  it("follows the payout timing setting for confirmed bookings", () => {
    const booking = { ...base, total: 4_000 };
    expect(bookingFinance(booking, [ok("DEPOSIT", 1000)], "ON_CONFIRMATION").payoutState).toBe(
      "DUE",
    );
    expect(bookingFinance(booking, [ok("DEPOSIT", 1000)], "AFTER_EVENT").payoutState).toBe("HELD");
    expect(
      bookingFinance({ ...booking, status: "COMPLETED" }, [ok("DEPOSIT", 1000)], "AFTER_EVENT")
        .payoutState,
    ).toBe("DUE");
  });

  it("holds the deposit while the hall has not confirmed", () => {
    const f = bookingFinance(
      { ...booking, total: 4_000, status: "AWAITING_HALL_CONFIRMATION" },
      [ok("DEPOSIT", 1000)],
      "ON_CONFIRMATION",
    );
    expect(f.payoutState).toBe("HELD");
    expect(f.balanceState).toBe("NONE");
  });

  it("caps the commission at the deposit held when the deposit % is below the commission %", () => {
    const f = bookingFinance(booking, [ok("DEPOSIT", 50_000)], "AFTER_EVENT");
    expect(f).toMatchObject({ retained: 50_000, commission: 50_000, hallShare: 0 });
    expect(f.payoutState).toBe("NONE");
  });

  it("takes commission on the retained part only for a cancelled booking", () => {
    const f = bookingFinance(
      { ...booking, status: "CANCELLED" },
      [ok("DEPOSIT", 250_000), ok("REFUND", 125_000)],
      "AFTER_EVENT",
    );
    expect(f).toMatchObject({
      retained: 125_000,
      commission: 12_500,
      hallShare: 112_500,
      payoutState: "DUE",
      balanceState: "NONE",
      balanceAmount: 0,
    });
  });

  it("owes nothing after a full refund", () => {
    const f = bookingFinance(
      { ...booking, status: "REJECTED" },
      [ok("DEPOSIT", 100_000), ok("REFUND", 100_000)],
      "AFTER_EVENT",
    );
    expect(f).toMatchObject({ retained: 0, hallShare: 0, payoutState: "NONE", heldByPlatform: 0 });
  });

  it("is PAID once the payout is released, and no longer held by the platform", () => {
    const f = bookingFinance(
      { ...booking, status: "COMPLETED", total: 400_000 },
      [ok("DEPOSIT", 100_000), ok("COMMISSION", 40_000), ok("PAYOUT", 60_000)],
      "AFTER_EVENT",
    );
    expect(f).toMatchObject({ payoutState: "PAID", payoutOutstanding: 0, heldByPlatform: 0 });
  });

  it("shows the balance as paid once recorded", () => {
    const f = bookingFinance(
      { ...booking, balancePaidAt: new Date() },
      [ok("DEPOSIT", 1000)],
      "AFTER_EVENT",
    );
    expect(f.balanceState).toBe("PAID");
  });

  it("keeps every amount an integer", () => {
    const f = bookingFinance(
      { ...booking, total: 3_001, commissionPercent: 7.5 },
      [ok("DEPOSIT", 333)],
      "AFTER_EVENT",
    );
    expect(Number.isInteger(f.commission)).toBe(true);
    expect(f.commission + f.hallShare).toBe(333);
  });
});

describe("summarizeFinances", () => {
  it("adds up held, due and collected amounts", () => {
    const rows = [
      bookingFinance({ ...booking, total: 400_000 }, [ok("DEPOSIT", 100_000)], "AFTER_EVENT"),
      bookingFinance(
        { ...booking, status: "COMPLETED", total: 800_000 },
        [ok("DEPOSIT", 200_000)],
        "AFTER_EVENT",
      ),
      bookingFinance(
        { ...booking, status: "COMPLETED", total: 100_000, balancePaidAt: new Date() },
        [ok("DEPOSIT", 100_000), ok("COMMISSION", 10_000), ok("PAYOUT", 90_000)],
        "AFTER_EVENT",
      ),
    ];
    expect(summarizeFinances(rows)).toEqual({
      depositsPaid: 400_000,
      refunded: 0,
      heldByPlatform: 300_000,
      commission: 130_000,
      payoutsReceived: 90_000,
      payoutsDue: 120_000,
      payoutsHeld: 60_000,
      balancesDue: 1_500_000,
      balancesCollected: 750_000,
    });
  });
});

describe("canRecordBalance", () => {
  it("only for confirmed or completed bookings with an unpaid balance", () => {
    expect(canRecordBalance(booking)).toBe(true);
    expect(canRecordBalance({ ...booking, status: "COMPLETED" })).toBe(true);
    expect(canRecordBalance({ ...booking, balancePaidAt: new Date() })).toBe(false);
    expect(canRecordBalance({ ...booking, balanceAmount: 0 })).toBe(false);
    for (const status of [
      "AWAITING_PAYMENT",
      "AWAITING_HALL_CONFIRMATION",
      "CANCELLED",
      "REJECTED",
      "EXPIRED",
    ] as const)
      expect(canRecordBalance({ ...booking, status })).toBe(false);
  });
});
