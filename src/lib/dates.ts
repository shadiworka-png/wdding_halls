/**
 * Calendar-date helpers. Event dates are plain calendar days ("YYYY-MM-DD"),
 * stored as Postgres DATE and handled here as UTC midnights so no time zone
 * can shift a day. "Today" is computed in the platform time zone (settings).
 */
export type IsoDate = string; // YYYY-MM-DD
export type MonthRef = { year: number; month: number }; // month: 1-12

const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const ISO_MONTH = /^(\d{4})-(\d{2})$/;

export function toIsoDate(date: Date): IsoDate {
  return date.toISOString().slice(0, 10);
}

/** Parses "YYYY-MM-DD" into a UTC-midnight Date; null if malformed or not a real day. */
export function parseIsoDate(value: string | undefined | null): Date | null {
  const m = value ? ISO_DATE.exec(value) : null;
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d
    ? date
    : null;
}

export function isIsoDate(value: string | undefined | null): value is IsoDate {
  return parseIsoDate(value) !== null;
}

/** Today's calendar date in the given IANA time zone. */
export function todayIn(timeZone: string, now: Date = new Date()): IsoDate {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  const d = parseIsoDate(date);
  if (!d) throw new Error(`Invalid date: ${date}`);
  d.setUTCDate(d.getUTCDate() + days);
  return toIsoDate(d);
}

/** Whole days from `from` to `to` (negative if `to` is earlier). */
export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((parseIsoDate(to)!.getTime() - parseIsoDate(from)!.getTime()) / 86_400_000);
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(date: IsoDate): number {
  return parseIsoDate(date)!.getUTCDay();
}

export function parseMonth(value: string | undefined | null): MonthRef | null {
  const m = value ? ISO_MONTH.exec(value) : null;
  if (!m) return null;
  const [year, month] = [Number(m[1]), Number(m[2])];
  return month >= 1 && month <= 12 && year >= 2000 && year <= 2200 ? { year, month } : null;
}

export function monthOf(date: IsoDate): MonthRef {
  return { year: Number(date.slice(0, 4)), month: Number(date.slice(5, 7)) };
}

export function formatMonthKey({ year, month }: MonthRef): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function addMonths({ year, month }: MonthRef, n: number): MonthRef {
  const index = year * 12 + (month - 1) + n;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

export function compareMonths(a: MonthRef, b: MonthRef): number {
  return a.year * 12 + a.month - (b.year * 12 + b.month);
}

export function firstDayOfMonth({ year, month }: MonthRef): IsoDate {
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

/**
 * The weeks shown for a month view: full rows of 7 dates, starting on
 * `weekStartsOn`, padded with days of the neighbouring months.
 */
export function monthGrid(month: MonthRef, weekStartsOn: number): IsoDate[][] {
  const first = firstDayOfMonth(month);
  const lead = (weekdayOf(first) - weekStartsOn + 7) % 7;
  let cursor = addDays(first, -lead);
  const next = firstDayOfMonth(addMonths(month, 1));
  const weeks: IsoDate[][] = [];
  while (cursor < next) {
    const week: IsoDate[] = [];
    for (let i = 0; i < 7; i++) {
      week.push(cursor);
      cursor = addDays(cursor, 1);
    }
    weeks.push(week);
  }
  return weeks;
}
