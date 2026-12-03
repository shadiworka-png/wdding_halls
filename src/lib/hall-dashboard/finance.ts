/**
 * H-09: a hall's view of the money on each booking (SPEC §4.2–4.4). Pure;
 * amounts are integers in minor units.
 *
 *  - The deposit is paid to and held by the platform.
 *  - Refunds come out of the deposit; what is left is the "retained" deposit.
 *  - Commission (DECISIONS X-17) is the booking's commission % snapshot of the
 *    booking TOTAL, taken out of the retained deposit and capped at it; the
 *    rest of the retained deposit is the hall's payout (SPEC §4.3, §4.4).
 *    A cancelled booking never took place, so its commission is the % of
 *    the retained deposit only.
 *  - The payout falls due on confirmation or after the event (payoutTiming
 *    setting); a cancelled booking's retained deposit is due at once. The
 *    admin releases it (Phase 6): one COMMISSION and one PAYOUT row.
 *  - A refund still waiting to be sent by bank transfer (PENDING) is already
 *    owed to the customer, so it counts as refunded and holds the payout
 *    back until it is sent.
 *  - The remaining balance is paid by the customer directly at the hall and
 *    recorded by the manager (H-10, DECISIONS D-07).
 */
import { percentOf } from "@/lib/bookings/money";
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
  /** Refunded or owed back to the customer (includes refundPending). */
  refunded: number;
  /** Refunds recorded but not yet sent (manual bank transfers). */
  refundPending: number;
  retained: number;
  commission: number;
  hallShare: number;
  payoutReceived: number;
  commissionTaken: number;
  heldByPlatform: number;
  /** Paid out + commission beyond what is retained (a refund after the payout). */
  overpaid: number;
  payoutState: PayoutState;
  payoutOutstanding: number;
  /** The booking has reached the point where the platform settles with the hall. */
  settlementEligible: boolean;
  balanceAmount: number;
  balanceState: BalanceState;
};

export function bookingFinance(
  booking: {
    status: BookingStatusValue;
    total: number;
    balanceAmount: number;
    balancePaidAt: Date | null;
    commissionPercent: number;
  },
  txns: readonly FinanceTxn[],
  payoutTiming: "ON_CONFIRMATION" | "AFTER_EVENT",
): BookingFinance {
  const sum = (type: FinanceTxn["type"], status: FinanceTxn["status"] = "SUCCEEDED") =>
    txns.filter((x) => x.type === type && x.status === status).reduce((s, x) => s + x.amount, 0);
  const depositPaid = sum("DEPOSIT");
  const refundPending = sum("REFUND", "PENDING");
  const refunded = Math.min(depositPaid, sum("REFUND") + refundPending);
  const retained = depositPaid - refunded;
  const commission = bookingCommission(booking, retained);
  const hallShare = retained - commission;
  const payoutReceived = sum("PAYOUT");
  const commissionTaken = sum("COMMISSION");
  const heldByPlatform = Math.max(0, retained - payoutReceived - commissionTaken);
  const overpaid = Math.max(0, payoutReceived + commissionTaken - retained);

  const settlementEligible =
    retained > 0 &&
    (booking.status === "COMPLETED" ||
      booking.status === "CANCELLED" ||
      (booking.status === "CONFIRMED" && payoutTiming === "ON_CONFIRMATION"));

  let payoutState: PayoutState;
  if (hallShare <= 0) payoutState = "NONE";
  else if (payoutReceived >= hallShare) payoutState = "PAID";
  else if (settlementEligible && refundPending === 0) payoutState = "DUE";
  else payoutState = "HELD";

  const balanceApplies = booking.status === "CONFIRMED" || booking.status === "COMPLETED";
  const balanceState: BalanceState =
    !balanceApplies || booking.balanceAmount <= 0 ? "NONE" : booking.balancePaidAt ? "PAID" : "DUE";

  return {
    depositPaid,
    refunded,
    refundPending,
    retained,
    commission,
    hallShare,
    payoutReceived,
    commissionTaken,
    heldByPlatform,
    overpaid,
    payoutState,
    payoutOutstanding: Math.max(0, hallShare - payoutReceived),
    settlementEligible,
    balanceAmount: balanceApplies ? booking.balanceAmount : 0,
    balanceState,
  };
}

/**
 * DECISIONS X-17: commission = commission % of the booking total, never more
 * than the deposit the platform still holds (the platform has no other money
 * of the hall's to take it from). Cancelled bookings: % of the retained deposit.
 */
export function bookingCommission(
  booking: { status: BookingStatusValue; total: number; commissionPercent: number },
  retained: number,
): number {
  if (retained <= 0) return 0;
  const base = booking.status === "CANCELLED" ? retained : booking.total;
  return Math.min(retained, percentOf(base, booking.commissionPercent));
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
