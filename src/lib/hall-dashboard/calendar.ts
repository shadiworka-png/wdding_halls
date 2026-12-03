/**
 * The manager's month calendar (H-06, H-08): every day with the state of all
 * three periods, who holds each one, and whether the hall may close or
 * re-open it. Pure; the server passes in the slot rows and active bookings.
 */
import { monthGrid, type IsoDate, type MonthRef } from "@/lib/dates";
import { PERIODS } from "@/lib/validation/hall";
import {
  resolvePeriodStates,
  slotStateForBooking,
  summarizeDay,
  type DaySummary,
  type Occupancy,
  type PeriodValue,
  type SlotStateValue,
} from "@/lib/halls/availability";
import type { BookingStatusValue } from "@/lib/bookings/state-machine";
import { checkBlock, checkUnblock } from "./blocking";

export type ManagerSlotRow = {
  date: IsoDate;
  period: PeriodValue;
  state: SlotStateValue;
  bookingId: string | null;
  reason: string | null;
};

export type ManagerBooking = {
  id: string;
  code: string;
  date: IsoDate;
  period: PeriodValue;
  status: BookingStatusValue;
  guests: number;
  customerName: string;
};

export type ManagerPeriod = {
  period: PeriodValue;
  /** Effective state, after the FULL_DAY conflict rule. */
  state: SlotStateValue;
  /** The booking on exactly this period, if any. */
  booking: Pick<ManagerBooking, "code" | "status" | "customerName" | "guests"> | null;
  /** Closed by the hall on exactly this period. */
  closed: { reason: string | null } | null;
  canBlock: boolean;
  canUnblock: boolean;
};

export type ManagerDay = {
  date: IsoDate;
  inMonth: boolean;
  past: boolean;
  isToday: boolean;
  summary: DaySummary;
  periods: ManagerPeriod[];
};

export function buildManagerMonth(input: {
  month: MonthRef;
  weekStartsOn: number;
  today: IsoDate;
  horizon: IsoDate;
  rows: readonly ManagerSlotRow[];
  bookings: readonly ManagerBooking[];
}): ManagerDay[][] {
  const monthKey = `${input.month.year}-${String(input.month.month).padStart(2, "0")}`;
  return monthGrid(input.month, input.weekStartsOn).map((week) =>
    week.map((date): ManagerDay => {
      const rows = input.rows.filter((r) => r.date === date);
      const bookings = input.bookings.filter((b) => b.date === date);
      const occupancy: Occupancy[] = [
        ...rows.flatMap((r) =>
          r.state === "AVAILABLE" ? [] : [{ period: r.period, state: r.state }],
        ),
        ...bookings.flatMap((b) => {
          const state = slotStateForBooking(b.status);
          return state ? [{ period: b.period, state }] : [];
        }),
      ];
      const states = resolvePeriodStates(occupancy);
      const past = date < input.today;
      const slotRows = rows.map((r) => ({
        period: r.period,
        state: r.state,
        bookingId: r.bookingId,
      }));
      const activePeriods = bookings
        .filter((b) => slotStateForBooking(b.status))
        .map((b) => b.period);
      const periods = PERIODS.map((period): ManagerPeriod => {
        const booking = bookings.find((b) => b.period === period) ?? null;
        const row = rows.find((r) => r.period === period && r.state === "CLOSED" && !r.bookingId);
        return {
          period,
          state: states[period],
          booking: booking
            ? {
                code: booking.code,
                status: booking.status,
                customerName: booking.customerName,
                guests: booking.guests,
              }
            : null,
          closed: row ? { reason: row.reason } : null,
          canBlock: checkBlock({
            date,
            today: input.today,
            horizon: input.horizon,
            period,
            rows: slotRows,
            activeBookingPeriods: activePeriods,
          }).ok,
          canUnblock: checkUnblock({ date, today: input.today, period, rows: slotRows }).ok,
        };
      });
      return {
        date,
        inMonth: date.startsWith(monthKey),
        past,
        isToday: date === input.today,
        summary: summarizeDay(states, PERIODS, past),
        periods,
      };
    }),
  );
}
