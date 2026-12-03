/**
 * Booking money maths (SPEC §4.2–4.4). All amounts are integers in minor
 * units (halalas); percentages and refund tiers come from settings. Pure and
 * shared by the booking form (live summary) and the server (authoritative).
 */
import type { CancellationTier } from "@/server/settings/defaults";
import type { BookingStatusValue } from "./state-machine";

export type QuoteService = {
  id: string;
  name: string;
  priceType: "FLAT" | "PER_GUEST";
  price: number;
};

export type QuoteLine = {
  serviceId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
};

export type Quote = {
  hallPrice: number;
  packagePrice: number;
  services: QuoteLine[];
  servicesTotal: number;
  total: number;
  depositPercent: number;
  depositAmount: number;
  balanceAmount: number;
};

/** round(amount × percent / 100), never negative, always an integer. */
export function percentOf(amount: number, percent: number): number {
  if (!Number.isInteger(amount)) throw new Error("Money must be an integer in minor units");
  return Math.max(0, Math.round((amount * percent) / 100));
}

/**
 * Itemised price of a booking: hall price for the period and day, plus an
 * optional package, plus add-on services (FLAT once, PER_GUEST × guests).
 */
export function computeQuote(input: {
  hallPrice: number;
  packagePrice?: number | null;
  services: readonly QuoteService[];
  guests: number;
  depositPercent: number;
}): Quote {
  const packagePrice = input.packagePrice ?? 0;
  const services = input.services.map((s): QuoteLine => {
    const quantity = s.priceType === "PER_GUEST" ? input.guests : 1;
    return {
      serviceId: s.id,
      name: s.name,
      quantity,
      unitPrice: s.price,
      lineTotal: s.price * quantity,
    };
  });
  const servicesTotal = services.reduce((sum, l) => sum + l.lineTotal, 0);
  const total = input.hallPrice + packagePrice + servicesTotal;
  const depositAmount = Math.min(total, percentOf(total, input.depositPercent));
  return {
    hallPrice: input.hallPrice,
    packagePrice,
    services,
    servicesTotal,
    total,
    depositPercent: input.depositPercent,
    depositAmount,
    balanceAmount: total - depositAmount,
  };
}

export type Canceller = "CUSTOMER" | "HALL" | "PLATFORM";

/** Refund % for a customer cancelling a confirmed booking `daysBefore` days ahead. */
export function tierRefundPercent(tiers: readonly CancellationTier[], daysBefore: number): number {
  const sorted = [...tiers].sort((a, b) => b.minDaysBefore - a.minDaysBefore);
  return sorted.find((t) => daysBefore >= t.minDaysBefore)?.refundPercent ?? 0;
}

export type CancellationQuote =
  | { allowed: false; reason: "notCancellable" | "eventPassed" }
  | { allowed: true; refundPercent: number; refundAmount: number; retainedAmount: number };

/**
 * What a cancellation refunds (SPEC §4.3):
 *  - before payment: nothing was paid, nothing to refund;
 *  - paid but not yet confirmed by the hall: 100%;
 *  - confirmed, by the customer: the tier for the days left before the event;
 *  - confirmed, by the hall or the platform: the hall/platform percent (100%).
 * The hall cancels only a confirmed booking (before that it rejects).
 */
export function cancellationQuote(input: {
  status: BookingStatusValue;
  by: Canceller;
  depositAmount: number;
  daysBefore: number;
  tiers: readonly CancellationTier[];
  hallOrPlatformPercent: number;
}): CancellationQuote {
  const { status, by } = input;
  const paid = input.depositAmount;
  const result = (refundPercent: number): CancellationQuote => {
    const refundAmount = Math.min(paid, percentOf(paid, refundPercent));
    return { allowed: true, refundPercent, refundAmount, retainedAmount: paid - refundAmount };
  };

  if (status === "AWAITING_PAYMENT") {
    if (by === "HALL") return { allowed: false, reason: "notCancellable" };
    return { allowed: true, refundPercent: 0, refundAmount: 0, retainedAmount: 0 };
  }
  if (status === "AWAITING_HALL_CONFIRMATION") {
    if (by === "HALL") return { allowed: false, reason: "notCancellable" };
    return result(100);
  }
  if (status === "CONFIRMED") {
    if (input.daysBefore < 0) return { allowed: false, reason: "eventPassed" };
    if (by === "CUSTOMER") return result(tierRefundPercent(input.tiers, input.daysBefore));
    return result(input.hallOrPlatformPercent);
  }
  return { allowed: false, reason: "notCancellable" };
}

/** Splits money owed to a hall into the platform commission and the hall's share. */
export function splitCommission(amount: number, commissionPercent: number) {
  const commission = Math.min(amount, percentOf(amount, commissionPercent));
  return { commission, hallShare: amount - commission };
}
