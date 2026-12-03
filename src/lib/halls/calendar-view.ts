/**
 * Turns a built calendar month into display-ready strings (Gregorian and
 * Hijri labels, prices) on the server, so the client calendar renders
 * exactly what the server formatted.
 */
import { formatDay, formatMoney, type DigitStyle } from "@/lib/format";
import {
  parseIsoDate,
  type IsoDate,
  type MonthRef,
  firstDayOfMonth,
  addMonths,
  addDays,
} from "@/lib/dates";
import type { CalendarDay } from "./calendar";
import type { DaySummary, PeriodValue, SlotStateValue } from "./availability";
import type { DayTypeValue } from "./pricing";

export type CalendarDayView = {
  date: IsoDate;
  inMonth: boolean;
  past: boolean;
  isToday: boolean;
  summary: DaySummary;
  dayType: DayTypeValue;
  dayNumber: string;
  hijriDay: string;
  /** Hijri month name, shown on the first day of a Hijri month or of the grid. */
  hijriMonth: string | null;
  gregorianLabel: string;
  hijriLabel: string;
  periods: { period: PeriodValue; state: SlotStateValue; price: string }[];
};

export type CalendarMonthView = {
  title: string;
  hijriTitle: string;
  weekdays: string[];
  weeks: CalendarDayView[][];
};

export function toCalendarView(input: {
  month: MonthRef;
  weeks: CalendarDay[][];
  today: IsoDate;
  currency: string;
  digits: DigitStyle;
}): CalendarMonthView {
  const { digits } = input;
  const hijri = (d: Date, o: Intl.DateTimeFormatOptions) =>
    formatDay(d, o, digits, "islamic-umalqura");
  const firstDate = parseIsoDate(firstDayOfMonth(input.month))!;
  const lastDate = parseIsoDate(addDays(firstDayOfMonth(addMonths(input.month, 1)), -1))!;
  const startHijri = hijri(firstDate, { month: "long", year: "numeric" });
  const endHijri = hijri(lastDate, { month: "long", year: "numeric" });

  const weeks = input.weeks.map((week) =>
    week.map((day): CalendarDayView => {
      const d = parseIsoDate(day.date)!;
      const hijriDay = hijri(d, { day: "numeric" });
      const firstInMonth = day.inMonth && day.date.endsWith("-01");
      const showMonth = firstInMonth || /^(1|١)$/.test(hijriDay);
      return {
        date: day.date,
        inMonth: day.inMonth,
        past: day.past,
        isToday: day.date === input.today,
        summary: day.summary,
        dayType: day.dayType,
        dayNumber: formatDay(d, { day: "numeric" }, digits),
        hijriDay,
        hijriMonth: showMonth ? hijri(d, { month: "short" }) : null,
        gregorianLabel: formatDay(
          d,
          { weekday: "long", day: "numeric", month: "long", year: "numeric" },
          digits,
        ),
        hijriLabel: hijri(d, { day: "numeric", month: "long", year: "numeric" }),
        periods: day.periods.map((p) => ({
          period: p.period,
          state: p.state,
          price: formatMoney(p.price, input.currency, digits),
        })),
      };
    }),
  );

  return {
    title: formatDay(firstDate, { month: "long", year: "numeric" }, digits),
    hijriTitle: startHijri === endHijri ? startHijri : `${startHijri} – ${endHijri}`,
    weekdays: (input.weeks[0] ?? []).map((day) =>
      formatDay(parseIsoDate(day.date)!, { weekday: "short" }, digits),
    ),
    weeks,
  };
}
