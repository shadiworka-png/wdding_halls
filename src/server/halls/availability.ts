import "server-only";
import { prisma } from "@/lib/prisma";
import { parseIsoDate, toIsoDate, type IsoDate } from "@/lib/dates";
import { slotStateForBooking, type Occupancy } from "@/lib/halls/availability";

const ACTIVE_BOOKING_STATUSES = [
  "AWAITING_PAYMENT",
  "AWAITING_HALL_CONFIRMATION",
  "CONFIRMED",
] as const;

/** hallId -> date -> blocking entries. Missing = nothing blocks that date. */
export type OccupancyMap = Map<string, Map<IsoDate, Occupancy[]>>;

/**
 * Everything that blocks the given halls between two dates (inclusive):
 * CalendarSlot rows that are not AVAILABLE (hall blocks, holds) and active
 * bookings. Reading bookings too keeps the calendar right even if a slot row
 * is missing. Apply resolvePeriodStates() to each date's entries.
 */
export async function getOccupancy(
  hallIds: readonly string[],
  from: IsoDate,
  to: IsoDate,
): Promise<OccupancyMap> {
  const map: OccupancyMap = new Map();
  if (hallIds.length === 0) return map;
  const range = { gte: parseIsoDate(from)!, lte: parseIsoDate(to)! };
  const ids = [...hallIds];

  const [slots, bookings] = await Promise.all([
    prisma.calendarSlot.findMany({
      where: { hallId: { in: ids }, date: range, state: { not: "AVAILABLE" } },
      select: { hallId: true, date: true, period: true, state: true },
    }),
    prisma.booking.findMany({
      where: { hallId: { in: ids }, date: range, status: { in: [...ACTIVE_BOOKING_STATUSES] } },
      select: { hallId: true, date: true, period: true, status: true },
    }),
  ]);

  const add = (hallId: string, date: Date, entry: Occupancy) => {
    const byDate = map.get(hallId) ?? new Map<IsoDate, Occupancy[]>();
    map.set(hallId, byDate);
    const key = toIsoDate(date);
    byDate.set(key, [...(byDate.get(key) ?? []), entry]);
  };

  for (const s of slots) {
    if (s.state !== "AVAILABLE") add(s.hallId, s.date, { period: s.period, state: s.state });
  }
  for (const b of bookings) {
    const state = slotStateForBooking(b.status);
    if (state) add(b.hallId, b.date, { period: b.period, state });
  }
  return map;
}
