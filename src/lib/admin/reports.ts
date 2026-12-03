/**
 * A-10: the platform's yearly report. Pure; the server passes in the rows.
 *
 *  - Bookings: requests created per month (by creation date, platform time zone).
 *  - Booking value: total of confirmed and completed bookings, by event month.
 *  - Money: deposits received, refunds, commission earned and payouts
 *    released, by the month the movement happened (SUCCEEDED rows only).
 *  - New users per month (customers, hall managers).
 *  - Top halls by booking value, top areas by confirmed bookings, and the
 *    year's cancellations, rejections and expiries.
 */
import { todayIn, type IsoDate } from "@/lib/dates";
import type { BookingStatusValue } from "@/lib/bookings/state-machine";

export type PlatformReportInput = {
  year: number;
  timezone: string;
  bookings: {
    createdAt: Date;
    date: IsoDate;
    status: BookingStatusValue;
    total: number;
    hallId: string;
    hallName: string;
    city: string;
    area: string;
  }[];
  txns: {
    createdAt: Date;
    type: "DEPOSIT" | "REFUND" | "PAYOUT" | "COMMISSION";
    status: "PENDING" | "SUCCEEDED" | "FAILED";
    amount: number;
  }[];
  users: { createdAt: Date; role: "CUSTOMER" | "HALL_MANAGER" | "HALL_STAFF" | "ADMIN" }[];
};

export type PlatformMonth = {
  month: number;
  requests: number;
  bookingValue: number;
  deposits: number;
  refunds: number;
  commission: number;
  payouts: number;
  newCustomers: number;
  newManagers: number;
};

export type PlatformReport = {
  year: number;
  months: PlatformMonth[];
  totals: Omit<PlatformMonth, "month">;
  topHalls: { hallId: string; name: string; bookings: number; value: number }[];
  topAreas: { city: string; area: string; bookings: number; value: number }[];
  outcomes: { CANCELLED: number; REJECTED: number; EXPIRED: number; CONFIRMED: number };
};

const realised = (s: BookingStatusValue) => s === "CONFIRMED" || s === "COMPLETED";

/** Year and month (1–12) of an instant, in the platform time zone. */
function localMonth(at: Date, timezone: string): { year: number; month: number } {
  const iso = todayIn(timezone, at);
  return { year: Number(iso.slice(0, 4)), month: Number(iso.slice(5, 7)) };
}

export function buildPlatformReport(input: PlatformReportInput, top = 5): PlatformReport {
  const months: PlatformMonth[] = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    requests: 0,
    bookingValue: 0,
    deposits: 0,
    refunds: 0,
    commission: 0,
    payouts: 0,
    newCustomers: 0,
    newManagers: 0,
  }));
  const inYear = (at: Date) => {
    const m = localMonth(at, input.timezone);
    return m.year === input.year ? months[m.month - 1]! : null;
  };

  const halls = new Map<string, PlatformReport["topHalls"][number]>();
  const areas = new Map<string, PlatformReport["topAreas"][number]>();
  const outcomes = { CANCELLED: 0, REJECTED: 0, EXPIRED: 0, CONFIRMED: 0 };

  for (const b of input.bookings) {
    const created = inYear(b.createdAt);
    if (created) created.requests++;
    if (Number(b.date.slice(0, 4)) !== input.year) continue;
    const eventMonth = months[Number(b.date.slice(5, 7)) - 1]!;
    if (b.status === "CANCELLED" || b.status === "REJECTED" || b.status === "EXPIRED")
      outcomes[b.status]++;
    if (!realised(b.status)) continue;
    outcomes.CONFIRMED++;
    eventMonth.bookingValue += b.total;
    const h = halls.get(b.hallId) ?? { hallId: b.hallId, name: b.hallName, bookings: 0, value: 0 };
    h.bookings++;
    h.value += b.total;
    halls.set(b.hallId, h);
    const key = `${b.city}|${b.area}`;
    const a = areas.get(key) ?? { city: b.city, area: b.area, bookings: 0, value: 0 };
    a.bookings++;
    a.value += b.total;
    areas.set(key, a);
  }

  const field = {
    DEPOSIT: "deposits",
    REFUND: "refunds",
    COMMISSION: "commission",
    PAYOUT: "payouts",
  } as const;
  for (const x of input.txns) {
    if (x.status !== "SUCCEEDED") continue;
    const m = inYear(x.createdAt);
    if (m) m[field[x.type]] += x.amount;
  }

  for (const u of input.users) {
    const m = inYear(u.createdAt);
    if (!m) continue;
    if (u.role === "CUSTOMER") m.newCustomers++;
    if (u.role === "HALL_MANAGER") m.newManagers++;
  }

  const totals = months.reduce(
    (acc, m) => {
      for (const k of Object.keys(acc) as (keyof typeof acc)[]) acc[k] += m[k];
      return acc;
    },
    {
      requests: 0,
      bookingValue: 0,
      deposits: 0,
      refunds: 0,
      commission: 0,
      payouts: 0,
      newCustomers: 0,
      newManagers: 0,
    },
  );

  const byValue = <T extends { value: number; bookings: number }>(a: T, b: T) =>
    b.value - a.value || b.bookings - a.bookings;
  return {
    year: input.year,
    months,
    totals,
    topHalls: [...halls.values()].sort(byValue).slice(0, top),
    topAreas: [...areas.values()]
      .sort((a, b) => b.bookings - a.bookings || b.value - a.value)
      .slice(0, top),
    outcomes,
  };
}
