/**
 * Slot availability rules (CLAUDE.md core rules):
 *  - one active booking per hall + date + period;
 *  - FULL_DAY conflicts with both MORNING and EVENING on the same date.
 *
 * A date's raw occupancy comes from CalendarSlot rows (hall blocks, holds)
 * and active bookings. This module turns that into the state shown for each
 * period, and a one-word summary for the day.
 */
import { PERIODS } from "@/lib/validation/hall";

export type PeriodValue = (typeof PERIODS)[number];
export const SLOT_STATES = ["AVAILABLE", "PENDING", "BOOKED", "CLOSED"] as const;
export type SlotStateValue = (typeof SLOT_STATES)[number];

export type BlockingState = Exclude<SlotStateValue, "AVAILABLE">;
export type Occupancy = { period: PeriodValue; state: BlockingState };
export type PeriodStates = Record<PeriodValue, SlotStateValue>;

/** Higher wins when two sources disagree about one slot. */
const SEVERITY: Record<SlotStateValue, number> = { AVAILABLE: 0, CLOSED: 1, PENDING: 2, BOOKED: 3 };

function worst(...states: SlotStateValue[]): SlotStateValue {
  return states.reduce((a, b) => (SEVERITY[b] > SEVERITY[a] ? b : a), "AVAILABLE");
}

/** Active booking statuses hold a slot; anything else frees it. */
export function slotStateForBooking(status: string): BlockingState | null {
  switch (status) {
    case "AWAITING_PAYMENT":
    case "AWAITING_HALL_CONFIRMATION":
      return "PENDING";
    case "CONFIRMED":
      return "BOOKED";
    default:
      return null;
  }
}

/** Effective state of every period on one date, applying the FULL_DAY conflict rule. */
export function resolvePeriodStates(entries: readonly Occupancy[]): PeriodStates {
  const own: PeriodStates = { MORNING: "AVAILABLE", EVENING: "AVAILABLE", FULL_DAY: "AVAILABLE" };
  for (const e of entries) own[e.period] = worst(own[e.period], e.state);
  return {
    MORNING: worst(own.MORNING, own.FULL_DAY),
    EVENING: worst(own.EVENING, own.FULL_DAY),
    FULL_DAY: worst(own.FULL_DAY, own.MORNING, own.EVENING),
  };
}

export function isPeriodFree(entries: readonly Occupancy[], period: PeriodValue): boolean {
  return resolvePeriodStates(entries)[period] === "AVAILABLE";
}

export type DaySummary = SlotStateValue | "PARTIAL" | "PAST";

/**
 * One label for a calendar day, over the periods the hall offers that day:
 * every offered period free -> AVAILABLE; some free -> PARTIAL; none free ->
 * the most serious state (BOOKED > PENDING > CLOSED). A hall that offers no
 * period that day is CLOSED.
 */
export function summarizeDay(
  states: PeriodStates,
  offered: readonly PeriodValue[],
  past: boolean,
): DaySummary {
  if (past) return "PAST";
  if (offered.length === 0) return "CLOSED";
  const free = offered.filter((p) => states[p] === "AVAILABLE").length;
  if (free === offered.length) return "AVAILABLE";
  if (free > 0) return "PARTIAL";
  return worst(...offered.map((p) => states[p]));
}

/** Periods in display order. */
export function sortPeriods(periods: Iterable<PeriodValue>): PeriodValue[] {
  const set = new Set(periods);
  return PERIODS.filter((p) => set.has(p));
}
