import { describe, expect, it } from "vitest";
import { bookingFinance, type FinanceTxn } from "@/lib/hall-dashboard/finance";
import { maxExtraRefund, settlementFor } from "./settlement";

const tx = (
  type: FinanceTxn["type"],
  amount: number,
  status: FinanceTxn["status"] = "SUCCEEDED",
): FinanceTxn => ({ type, amount, status });
const booking = {
  status: "COMPLETED" as const,
  total: 1_000_000,
  balanceAmount: 750_000,
  balancePaidAt: null,
  commissionPercent: 10,
};

describe("settlementFor (A-04)", () => {
  it("releases commission on the total and the rest of the deposit to the hall", () => {
    const f = bookingFinance(booking, [tx("DEPOSIT", 250_000)], "AFTER_EVENT");
    expect(settlementFor(f, { disputeOpen: false })).toEqual({
      releasable: true,
      payout: 150_000,
      commission: 100_000,
    });
  });

  it("waits for the event when payouts go out after it", () => {
    const f = bookingFinance(
      { ...booking, status: "CONFIRMED" },
      [tx("DEPOSIT", 250_000)],
      "AFTER_EVENT",
    );
    expect(settlementFor(f, { disputeOpen: false })).toMatchObject({
      releasable: false,
      reason: "notDue",
    });
    const onConfirm = bookingFinance(
      { ...booking, status: "CONFIRMED" },
      [tx("DEPOSIT", 250_000)],
      "ON_CONFIRMATION",
    );
    expect(settlementFor(onConfirm, { disputeOpen: false }).releasable).toBe(true);
  });

  it("is held while a dispute is open or a bank refund is not yet sent", () => {
    const f = bookingFinance(booking, [tx("DEPOSIT", 250_000)], "AFTER_EVENT");
    expect(settlementFor(f, { disputeOpen: true })).toMatchObject({ reason: "disputeOpen" });
    const pending = bookingFinance(
      { ...booking, status: "CANCELLED" },
      [tx("DEPOSIT", 250_000), tx("REFUND", 125_000, "PENDING")],
      "AFTER_EVENT",
    );
    expect(pending.refunded).toBe(125_000);
    expect(pending.refundPending).toBe(125_000);
    expect(settlementFor(pending, { disputeOpen: false })).toMatchObject({
      reason: "refundPending",
    });
  });

  it("on a customer cancellation takes commission on the retained deposit only", () => {
    const f = bookingFinance(
      { ...booking, status: "CANCELLED" },
      [tx("DEPOSIT", 250_000), tx("REFUND", 125_000)],
      "AFTER_EVENT",
    );
    expect(settlementFor(f, { disputeOpen: false })).toEqual({
      releasable: true,
      commission: 12_500,
      payout: 112_500,
    });
  });

  it("never releases twice", () => {
    const f = bookingFinance(
      booking,
      [tx("DEPOSIT", 250_000), tx("COMMISSION", 100_000), tx("PAYOUT", 150_000)],
      "AFTER_EVENT",
    );
    expect(f.heldByPlatform).toBe(0);
    expect(f.payoutState).toBe("PAID");
    expect(settlementFor(f, { disputeOpen: false })).toMatchObject({
      releasable: false,
      reason: "nothingToRelease",
    });
  });

  it("releases only the commission when the deposit is below the commission", () => {
    const f = bookingFinance(booking, [tx("DEPOSIT", 50_000)], "AFTER_EVENT");
    expect(settlementFor(f, { disputeOpen: false })).toEqual({
      releasable: true,
      commission: 50_000,
      payout: 0,
    });
  });

  it("has nothing to release after a full refund", () => {
    const f = bookingFinance(
      { ...booking, status: "REJECTED" },
      [tx("DEPOSIT", 250_000), tx("REFUND", 250_000)],
      "AFTER_EVENT",
    );
    expect(settlementFor(f, { disputeOpen: false })).toMatchObject({
      reason: "nothingToRelease",
    });
  });
});

describe("maxExtraRefund (A-05)", () => {
  it("is what the platform still holds, never money already paid out", () => {
    const held = bookingFinance(booking, [tx("DEPOSIT", 250_000)], "AFTER_EVENT");
    expect(maxExtraRefund(held)).toBe(250_000);
    const paid = bookingFinance(
      booking,
      [tx("DEPOSIT", 250_000), tx("COMMISSION", 100_000), tx("PAYOUT", 150_000)],
      "AFTER_EVENT",
    );
    expect(maxExtraRefund(paid)).toBe(0);
  });

  it("shows a refund made after the payout as overpaid", () => {
    const f = bookingFinance(
      booking,
      [
        tx("DEPOSIT", 250_000),
        tx("COMMISSION", 100_000),
        tx("PAYOUT", 150_000),
        tx("REFUND", 50_000),
      ],
      "AFTER_EVENT",
    );
    expect(f.overpaid).toBe(50_000);
  });
});
