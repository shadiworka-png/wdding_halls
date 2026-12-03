/**
 * Builds a hall's month calendar (SPEC §5.1, C-06): every day of the month
 * grid with the state and price of each period the hall offers that day.
 * Pure; the server passes in prices and occupancy.
 */
import { monthGrid, type IsoDate, type MonthRef } from "@/lib/dates";
import {
  resolvePeriodStates,
  summarizeDay,
  type DaySummary,
  type Occupancy,
  type PeriodValue,
  type SlotStateValue,
} from "./availability";
import {
  dayTypeFor,
  offeredPeriods,
  type CalendarRules,
  type DayTypeValue,
  type PriceRow,
} from "./pricing";

export type CalendarPeriod = { period: PeriodValue; state: SlotStateValue; price: number };

export type CalendarDay = {
  date: IsoDate;
  inMonth: boolean;
  past: boolean;
  dayType: DayTypeValue;
  summary: DaySummary;
  /** Offered periods only. Past days still list them, but cannot be chosen. */
  periods: CalendarPeriod[];
};

export function buildCalendarMonth(input: {
  month: MonthRef;
  weekStartsOn: number;
  today: IsoDate;
  /** Last bookable day; later days show as CLOSED. */
  horizon: IsoDate;
  pricing: readonly PriceRow[];
  occupancy: ReadonlyMap<IsoDate, readonly Occupancy[]> | undefined;
  rules: CalendarRules;
}): CalendarDay[][] {
  return monthGrid(input.month, input.weekStartsOn).map((week) =>
    week.map((date) => {
      const dayType = dayTypeFor(date, input.rules);
      const states = resolvePeriodStates(input.occupancy?.get(date) ?? []);
      const beyond = date > input.horizon;
      const periods = offeredPeriods(input.pricing, dayType).map(({ period, price }) => ({
        period,
        price,
        state: beyond ? ("CLOSED" as const) : states[period],
      }));
      const past = date < input.today;
      return {
        date,
        inMonth:
          date.slice(0, 7) === `${input.month.year}-${String(input.month.month).padStart(2, "0")}`,
        past,
        dayType,
        summary:
          beyond && !past
            ? "CLOSED"
            : summarizeDay(
                states,
                periods.map((p) => p.period),
                past,
              ),
        periods,
      };
    }),
  );
}
