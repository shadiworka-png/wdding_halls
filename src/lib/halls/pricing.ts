/**
 * Which price applies to a hall + date + period. Pure and shared by search,
 * the hall page and (Phase 4) the booking summary. Amounts are minor units.
 *
 * Day type: a date inside a configured season is SEASON; otherwise a weekday
 * listed in `weekendDays` is WEEKEND; otherwise WEEKDAY (all from settings).
 *
 * Missing prices fall back to a cheaper day type the manager did set:
 * SEASON -> WEEKEND -> WEEKDAY, and WEEKEND -> WEEKDAY. A WEEKDAY gap has no
 * fallback, so a hall that priced a period for weekends only does not offer
 * it on weekdays. A period with no price at all is not offered.
 */
import { DAY_TYPES, PERIODS } from "@/lib/validation/hall";
import { weekdayOf, type IsoDate } from "@/lib/dates";
import type { SeasonRange } from "@/server/settings/defaults";
import type { PeriodValue } from "./availability";

export type DayTypeValue = (typeof DAY_TYPES)[number];
export type PriceRow = { period: PeriodValue; dayType: DayTypeValue; price: number };
export type CalendarRules = { weekendDays: readonly number[]; seasons: readonly SeasonRange[] };

export function dayTypeFor(date: IsoDate, rules: CalendarRules): DayTypeValue {
  if (rules.seasons.some((s) => s.from <= date && date <= s.to)) return "SEASON";
  if (rules.weekendDays.includes(weekdayOf(date))) return "WEEKEND";
  return "WEEKDAY";
}

const FALLBACK: Record<DayTypeValue, DayTypeValue[]> = {
  SEASON: ["SEASON", "WEEKEND", "WEEKDAY"],
  WEEKEND: ["WEEKEND", "WEEKDAY"],
  WEEKDAY: ["WEEKDAY"],
};

/** The hall's price for a period on a day type, or null if it does not offer it. */
export function priceFor(
  rows: readonly PriceRow[],
  period: PeriodValue,
  dayType: DayTypeValue,
): number | null {
  for (const dt of FALLBACK[dayType]) {
    const row = rows.find((r) => r.period === period && r.dayType === dt);
    if (row) return row.price;
  }
  return null;
}

/** Periods the hall offers on a given day type, each with its price, in display order. */
export function offeredPeriods(
  rows: readonly PriceRow[],
  dayType: DayTypeValue,
): { period: PeriodValue; price: number }[] {
  return PERIODS.flatMap((period) => {
    const price = priceFor(rows, period, dayType);
    return price === null ? [] : [{ period, price }];
  });
}

/** Lowest price the hall lists, optionally for one period only. */
export function startingPrice(rows: readonly PriceRow[], period?: PeriodValue): number | null {
  const prices = rows.filter((r) => !period || r.period === period).map((r) => r.price);
  return prices.length ? Math.min(...prices) : null;
}
