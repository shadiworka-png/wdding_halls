import { daysBetween, type IsoDate } from "@/lib/dates";

/**
 * Rescheduling rules (C-15, SPEC §4.3). Pure: no DB.
 *
 * One free move of a CONFIRMED booking to another free date and period at the
 * same hall, asked at least `minDaysBefore` days before the current event
 * date, and only if the hall agrees. The price is not recalculated: the
 * booking keeps its total, deposit and balance ("free" move).
 */
export type RescheduleBlock =
  "notConfirmed" | "tooLateToReschedule" | "rescheduleUsed" | "reschedulePending";

export function rescheduleEligibility(input: {
  status: string;
  eventDate: IsoDate;
  today: IsoDate;
  minDaysBefore: number;
  approvedCount: number;
  maxPerBooking: number;
  hasPending: boolean;
}): { ok: true } | { ok: false; reason: RescheduleBlock } {
  if (input.status !== "CONFIRMED") return { ok: false, reason: "notConfirmed" };
  if (input.hasPending) return { ok: false, reason: "reschedulePending" };
  if (input.approvedCount >= input.maxPerBooking) return { ok: false, reason: "rescheduleUsed" };
  if (daysBetween(input.today, input.eventDate) < input.minDaysBefore)
    return { ok: false, reason: "tooLateToReschedule" };
  return { ok: true };
}

/** The new slot must differ from the current one and be today or later, within the horizon. */
export function rescheduleTargetError(input: {
  from: { date: IsoDate; period: string };
  to: { date: IsoDate; period: string };
  today: IsoDate;
  horizon: IsoDate;
}): "sameSlot" | "dateOutOfRange" | null {
  if (input.from.date === input.to.date && input.from.period === input.to.period) return "sameSlot";
  if (input.to.date <= input.today || input.to.date > input.horizon) return "dateOutOfRange";
  return null;
}

/** The periods a slot overlaps on the same date (FULL_DAY overlaps both halves). */
export function overlappingPeriods(period: string): ("MORNING" | "EVENING" | "FULL_DAY")[] {
  return period === "FULL_DAY"
    ? ["MORNING", "EVENING", "FULL_DAY"]
    : [period as "MORNING" | "EVENING", "FULL_DAY"];
}
