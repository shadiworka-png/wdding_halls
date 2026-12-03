/**
 * A-04: what the admin releases to a hall for one booking (SPEC §4.4,
 * DECISIONS X-17). Pure; amounts are integers in minor units.
 *
 * On release the platform records two movements, once per booking:
 *  - COMMISSION: the platform's share (commission − already taken);
 *  - PAYOUT: the hall's share (retained deposit − commission − already paid).
 * A booking is released only when it is eligible (completed, cancelled with
 * money retained, or confirmed when payouts go out on confirmation), no
 * refund is still waiting to be sent, and no dispute is open.
 */
import type { BookingFinance } from "@/lib/hall-dashboard/finance";

export type SettlementBlock = "notDue" | "refundPending" | "disputeOpen" | "nothingToRelease";

export type Settlement =
  | { releasable: true; payout: number; commission: number }
  | { releasable: false; reason: SettlementBlock; payout: number; commission: number };

export function settlementFor(finance: BookingFinance, opts: { disputeOpen: boolean }): Settlement {
  const payout = Math.max(0, finance.hallShare - finance.payoutReceived);
  const commission = Math.max(0, finance.commission - finance.commissionTaken);
  const blocked = (reason: SettlementBlock): Settlement => ({
    releasable: false,
    reason,
    payout,
    commission,
  });
  if (payout + commission <= 0) return blocked("nothingToRelease");
  if (!finance.settlementEligible) return blocked("notDue");
  if (finance.refundPending > 0) return blocked("refundPending");
  if (opts.disputeOpen) return blocked("disputeOpen");
  return { releasable: true, payout, commission };
}

/**
 * A-05 / A-07: the most the admin can refund on top of the policy refund:
 * what the platform still holds of the deposit (never what it already paid
 * out to the hall).
 */
export function maxExtraRefund(finance: BookingFinance): number {
  return finance.heldByPlatform;
}
