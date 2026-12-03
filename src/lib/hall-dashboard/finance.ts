/**
 * H-09: a hall's view of the money on each booking (SPEC §4.2–4.4). Pure;
 * amounts are integers in minor units.
 *
 *  - The deposit is paid to and held by the platform.
 *  - Refunds come out of the deposit; what is left is the "retained" deposit.
 *  - The platform keeps its commission (the booking's commission % snapshot)
 *    on the retained deposit; the rest is the hall's payout (SPEC §4.3, §4.4).
 *  - The payout falls due on confirmation or after the event (payoutTiming
 *    setting); a cancelled booking's retained deposit is due at once.
 *    Admin releases payouts in Phase 6; until then they show as due.
 *  - The remaining balance is paid by the customer directly at the hall and
 *    recorded by the manager (H-10, DECISIONS D-07).
 */
import { splitCommission } from "@/lib/bookings/money";
import type { BookingStatusValue } from "@/lib/bookings/state-machine";

export type FinanceTxn = {
  type: "DEPOSIT" | "REFUND" | "PAYOUT" | "COMMISSION";
  status: "PENDING" | "SUCCEEDED" | "FAILED";
  amount: number;
};

export type PayoutState = "NONE" | "HELD" | "DUE" | "PAID";
export type BalanceState = "NONE" | "DUE" | "PAID";

export type BookingFinance = {
  depositPaid: number;
  refunded: number;
  retained: number;
  commission: number;
  hallShare: number;
  payoutReceived: number;
  heldByPlatform: number;
  payoutState: PayoutState;
  payoutOutstanding: number;
  balanceAmount: number;
  balanceState: BalanceState;
};

export function bookingFinance(
  booking: {
    status: BookingStatusValue;
    balanceAmount: number;
    balancePaidAt: Date | null;
    commissionPercent: number;
  },
  txns: readonly FinanceTxn[],
  payoutTiming: "ON_CONFIRMATION" | "AFTER_EVENT",
): BookingFinance {
  const sum = (type: FinanceTxn["type"]) =>
    txns
      .filter((x) => x.type === type && x.status === "SUCCEEDED")
      .reduce((s, x) => s + x.amount, 0);
  const depositPaid = sum("DEPOSIT");
  const refunded = Math.min(depositPaid, sum("REFUND"));
  const retained = depositPaid - refunded;
  const { commission, hallShare } = splitCommission(retained, booking.commissionPercent);
  const payoutReceived = sum("PAYOUT");
  const commissionTaken = sum("COMMISSION");
  const heldByPlatform = Math.max(0, retained - payoutReceived - commissionTaken);

  let payoutState: PayoutState;
  if (hallShare <= 0) payoutState = "NONE";
  else if (payoutReceived >= hallShare) payoutState = "PAID";
  else if (booking.status === "COMPLETED" || booking.status === "CANCELLED") payoutState = "DUE";
  else if (booking.status === "CONFIRMED")
    payoutState = payoutTiming === "ON_CONFIRMATION" ? "DUE" : "HELD";
  else payoutState = "HELD";

  const balanceApplies = booking.status === "CONFIRMED" || booking.status === "COMPLETED";
  const balanceState: BalanceState =
    !balanceApplies || booking.balanceAmount <= 0 ? "NONE" : booking.balancePaidAt ? "PAID" : "DUE";

  return {
    depositPaid,
    refunded,
    retained,
    commission,
    hallShare,
    payoutReceived,
    heldByPlatform,
    payoutState,
    payoutOutstanding: Math.max(0, hallShare - payoutReceived),
    balanceAmount: balanceApplies ? booking.balanceAmount : 0,
    balanceState,
  };
}

export type FinanceSummary = {
  depositsPaid: number;
  refunded: number;
  heldByPlatform: number;
  commission: number;
  payoutsReceived: number;
  payoutsDue: number;
  payoutsHeld: number;
  balancesDue: number;
  balancesCollected: number;
};

export function summarizeFinances(rows: readonly BookingFinance[]): FinanceSummary {
  const total = (f: (r: BookingFinance) => number) => rows.reduce((s, r) => s + f(r), 0);
  return {
    depositsPaid: total((r) => r.depositPaid),
    refunded: total((r) => r.refunded),
    heldByPlatform: total((r) => r.heldByPlatform),
    commission: total((r) => r.commission),
    payoutsReceived: total((r) => r.payoutReceived),
    payoutsDue: total((r) => (r.payoutState === "DUE" ? r.payoutOutstanding : 0)),
    payoutsHeld: total((r) => (r.payoutState === "HELD" ? r.payoutOutstanding : 0)),
    balancesDue: total((r) => (r.balanceState === "DUE" ? r.balanceAmount : 0)),
    balancesCollected: total((r) => (r.balanceState === "PAID" ? r.balanceAmount : 0)),
  };
}

/** H-10: the manager can record the balance once, on a confirmed or completed booking. */
export function canRecordBalance(booking: {
  status: BookingStatusValue;
  balanceAmount: number;
  balancePaidAt: Date | null;
}): boolean {
  return (
    (booking.status === "CONFIRMED" || booking.status === "COMPLETED") &&
    booking.balanceAmount > 0 &&
    !booking.balancePaidAt
  );
}
