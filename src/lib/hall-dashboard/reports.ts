/**
 * H-12: a hall manager's yearly report. Pure; the server passes in the
 * bookings whose event date falls in the year.
 *
 *  - Occupancy: days with a confirmed or completed booking ÷ calendar days,
 *    per hall (a day counts once even with a morning and an evening booking).
 *  - Revenue: total value (hall + package + services) of confirmed and
 *    completed bookings, by event month.
 *  - Top packages: confirmed and completed bookings per package.
 *  - Cancellations: cancelled bookings by who cancelled, plus rejected and
 *    expired requests.
 */
import { addDays, addMonths, firstDayOfMonth, type IsoDate } from "@/lib/dates";
import type { BookingStatusValue } from "@/lib/bookings/state-machine";

export type ReportBooking = {
  hallId: string;
  date: IsoDate;
  status: BookingStatusValue;
  total: number;
  packageName: string | null;
  cancelledBy: "CUSTOMER" | "HALL" | "PLATFORM" | null;
};

export type ReportMonth = {
  month: number;
  bookings: number;
  bookedDays: number;
  availableDays: number;
  /** Percent with one decimal, e.g. 12.5. */
  occupancy: number;
  revenue: number;
  cancelled: number;
};

export type HallReport = {
  year: number;
  months: ReportMonth[];
  totals: Omit<ReportMonth, "month">;
  topPackages: { name: string; bookings: number; revenue: number }[];
  cancellations: {
    CUSTOMER: number;
    HALL: number;
    PLATFORM: number;
    REJECTED: number;
    EXPIRED: number;
  };
};

const isRealised = (s: BookingStatusValue) => s === "CONFIRMED" || s === "COMPLETED";

export function daysInMonth(year: number, month: number): number {
  return Number(addDays(firstDayOfMonth(addMonths({ year, month }, 1)), -1).slice(8, 10));
}

function percent(part: number, whole: number) {
  return whole === 0 ? 0 : Math.round((part / whole) * 1000) / 10;
}

export function buildHallReport(input: {
  year: number;
  hallCount: number;
  bookings: readonly ReportBooking[];
}): HallReport {
  const { year, hallCount } = input;
  const inYear = input.bookings.filter((b) => Number(b.date.slice(0, 4)) === year);

  const months: ReportMonth[] = Array.from({ length: 12 }, (_, i) => {
    const month = i + 1;
    const rows = inYear.filter((b) => Number(b.date.slice(5, 7)) === month);
    const realised = rows.filter((b) => isRealised(b.status));
    const bookedDays = new Set(realised.map((b) => `${b.hallId}:${b.date}`)).size;
    const availableDays = daysInMonth(year, month) * hallCount;
    return {
      month,
      bookings: realised.length,
      bookedDays,
      availableDays,
      occupancy: percent(bookedDays, availableDays),
      revenue: realised.reduce((s, b) => s + b.total, 0),
      cancelled: rows.filter((b) => b.status === "CANCELLED").length,
    };
  });

  const sum = (f: (m: ReportMonth) => number) => months.reduce((s, m) => s + f(m), 0);
  const bookedDays = sum((m) => m.bookedDays);
  const availableDays = sum((m) => m.availableDays);

  const packages = new Map<string, { name: string; bookings: number; revenue: number }>();
  for (const b of inYear) {
    if (!isRealised(b.status) || !b.packageName) continue;
    const p = packages.get(b.packageName) ?? { name: b.packageName, bookings: 0, revenue: 0 };
    p.bookings += 1;
    p.revenue += b.total;
    packages.set(b.packageName, p);
  }

  const count = (f: (b: ReportBooking) => boolean) => inYear.filter(f).length;
  return {
    year,
    months,
    totals: {
      bookings: sum((m) => m.bookings),
      bookedDays,
      availableDays,
      occupancy: percent(bookedDays, availableDays),
      revenue: sum((m) => m.revenue),
      cancelled: sum((m) => m.cancelled),
    },
    topPackages: [...packages.values()].sort(
      (a, b) => b.bookings - a.bookings || b.revenue - a.revenue || a.name.localeCompare(b.name),
    ),
    cancellations: {
      CUSTOMER: count((b) => b.status === "CANCELLED" && b.cancelledBy === "CUSTOMER"),
      HALL: count((b) => b.status === "CANCELLED" && b.cancelledBy === "HALL"),
      PLATFORM: count((b) => b.status === "CANCELLED" && b.cancelledBy === "PLATFORM"),
      REJECTED: count((b) => b.status === "REJECTED"),
      EXPIRED: count((b) => b.status === "EXPIRED"),
    },
  };
}
