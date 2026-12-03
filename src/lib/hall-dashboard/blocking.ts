/**
 * H-06: rules for closing (blocking) and re-opening a hall's date + period.
 * Pure; the server applies them inside the same per-date lock that booking
 * requests take, so a block and a booking can never both win one slot.
 *
 *  - A period can be closed only if nothing holds it or a conflicting period
 *    (FULL_DAY conflicts with MORNING and EVENING): no pending or confirmed
 *    booking. A closed slot is never taken from a customer.
 *  - Past dates cannot be closed or re-opened.
 *  - Only a slot the hall closed (CLOSED with no booking) can be re-opened.
 */
import type { IsoDate } from "@/lib/dates";
import type { PeriodValue, SlotStateValue } from "@/lib/halls/availability";

export type SlotRow = { period: PeriodValue; state: SlotStateValue; bookingId: string | null };

export type BlockResult =
  | { ok: true }
  | { ok: false; reason: "pastDate" | "dateOutOfRange" | "slotTaken" | "alreadyClosed" };

export type UnblockResult = { ok: true } | { ok: false; reason: "pastDate" | "notBlocked" };

export function conflictingPeriods(period: PeriodValue): PeriodValue[] {
  return period === "FULL_DAY" ? ["MORNING", "EVENING", "FULL_DAY"] : [period, "FULL_DAY"];
}

/**
 * @param rows   CalendarSlot rows of that hall and date
 * @param activeBookingPeriods periods of active bookings that date (pending or confirmed)
 */
export function checkBlock(input: {
  date: IsoDate;
  today: IsoDate;
  horizon: IsoDate;
  period: PeriodValue;
  rows: readonly SlotRow[];
  activeBookingPeriods: readonly PeriodValue[];
}): BlockResult {
  if (input.date < input.today) return { ok: false, reason: "pastDate" };
  if (input.date > input.horizon) return { ok: false, reason: "dateOutOfRange" };
  const conflicts = conflictingPeriods(input.period);
  const held =
    input.activeBookingPeriods.some((p) => conflicts.includes(p)) ||
    input.rows.some(
      (r) =>
        conflicts.includes(r.period) &&
        (r.state === "PENDING" || r.state === "BOOKED" || r.bookingId !== null),
    );
  if (held) return { ok: false, reason: "slotTaken" };
  const closed = (p: PeriodValue) => input.rows.some((r) => r.period === p && r.state === "CLOSED");
  if (closed(input.period) || (input.period !== "FULL_DAY" && closed("FULL_DAY")))
    return { ok: false, reason: "alreadyClosed" };
  return { ok: true };
}

export function checkUnblock(input: {
  date: IsoDate;
  today: IsoDate;
  period: PeriodValue;
  rows: readonly SlotRow[];
}): UnblockResult {
  if (input.date < input.today) return { ok: false, reason: "pastDate" };
  const row = input.rows.find((r) => r.period === input.period);
  if (!row || row.state !== "CLOSED" || row.bookingId !== null)
    return { ok: false, reason: "notBlocked" };
  return { ok: true };
}
