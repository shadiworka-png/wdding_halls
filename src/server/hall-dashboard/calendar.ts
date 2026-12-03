import "server-only";
import { prisma } from "@/lib/prisma";
import { parseIsoDate, toIsoDate, todayIn, type IsoDate } from "@/lib/dates";
import { searchHorizon } from "@/lib/halls/search-params";
import { ACTIVE_BOOKING_STATUSES } from "@/lib/bookings/state-machine";
import { checkBlock, checkUnblock, conflictingPeriods } from "@/lib/hall-dashboard/blocking";
import type { PeriodValue } from "@/lib/halls/availability";
import { blockSlotSchema, unblockSlotSchema } from "@/lib/validation/hall-dashboard";
import { writeAudit } from "@/server/audit";
import { lockSlotDate } from "@/server/bookings/service";
import type { Settings } from "@/server/settings/defaults";
import { DashboardError, requireHallCapability, type Actor } from "./access";
import { parseOrThrow } from "./parse";

type CalendarSettings = Pick<Settings, "timezone" | "calendarMonthsAhead">;

/**
 * H-06: close (block) and re-open a date + period for maintenance or an
 * offline booking. Runs under the same per-date advisory lock as booking
 * requests (bookings/service lockSlotDate), so a block and a request for the
 * same slot are serialised: one of them sees the other and is refused.
 */
export async function blockSlot(
  actor: Actor,
  input: unknown,
  settings: CalendarSettings,
  now: Date = new Date(),
) {
  const data = parseOrThrow(blockSlotSchema, input);
  const today = todayIn(settings.timezone, now);
  const date = parseIsoDate(data.date)!;
  return prisma.$transaction(async (tx) => {
    const { hall } = await requireHallCapability(tx, actor, data.hallId, "blockDates");
    await lockSlotDate(tx, hall.id, data.date);
    const [rows, bookings] = await Promise.all([
      tx.calendarSlot.findMany({
        where: { hallId: hall.id, date },
        select: { period: true, state: true, bookingId: true },
      }),
      tx.booking.findMany({
        where: {
          hallId: hall.id,
          date,
          period: { in: conflictingPeriods(data.period) },
          status: { in: [...ACTIVE_BOOKING_STATUSES] },
        },
        select: { period: true },
      }),
    ]);
    const check = checkBlock({
      date: data.date,
      today,
      horizon: searchHorizon(today, settings.calendarMonthsAhead),
      period: data.period,
      rows,
      activeBookingPeriods: bookings.map((b) => b.period),
    });
    if (!check.ok) throw new DashboardError(check.reason);
    const reason = data.reason || null;
    await tx.calendarSlot.upsert({
      where: { hallId_date_period: { hallId: hall.id, date, period: data.period } },
      update: { state: "CLOSED", reason, bookingId: null },
      create: { hallId: hall.id, date, period: data.period, state: "CLOSED", reason },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "SLOT_BLOCKED",
      entityType: "Hall",
      entityId: hall.id,
      after: { date: data.date, period: data.period, reason },
    });
  });
}

export async function unblockSlot(
  actor: Actor,
  input: unknown,
  settings: CalendarSettings,
  now: Date = new Date(),
) {
  const data = parseOrThrow(unblockSlotSchema, input);
  const today = todayIn(settings.timezone, now);
  const date = parseIsoDate(data.date)!;
  return prisma.$transaction(async (tx) => {
    const { hall } = await requireHallCapability(tx, actor, data.hallId, "blockDates");
    await lockSlotDate(tx, hall.id, data.date);
    const rows = await tx.calendarSlot.findMany({
      where: { hallId: hall.id, date },
      select: { id: true, period: true, state: true, bookingId: true, reason: true },
    });
    const check = checkUnblock({ date: data.date, today, period: data.period, rows });
    if (!check.ok) throw new DashboardError(check.reason);
    const row = rows.find((r) => r.period === data.period)!;
    await tx.calendarSlot.delete({ where: { id: row.id } });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "SLOT_UNBLOCKED",
      entityType: "Hall",
      entityId: hall.id,
      before: { date: data.date, period: data.period, reason: row.reason },
    });
  });
}

/** Raw month data for the manager calendar (slot rows and bookings, incl. who booked). */
export async function getHallCalendarData(hallId: string, from: IsoDate, to: IsoDate) {
  const range = { gte: parseIsoDate(from)!, lte: parseIsoDate(to)! };
  const [rows, bookings] = await Promise.all([
    prisma.calendarSlot.findMany({
      where: { hallId, date: range },
      select: { date: true, period: true, state: true, bookingId: true, reason: true },
    }),
    prisma.booking.findMany({
      where: { hallId, date: range, status: { in: [...ACTIVE_BOOKING_STATUSES] } },
      select: {
        id: true,
        code: true,
        date: true,
        period: true,
        status: true,
        guests: true,
        customer: { select: { name: true } },
      },
    }),
  ]);
  return {
    rows: rows.map((r) => ({ ...r, date: toIsoDate(r.date), period: r.period as PeriodValue })),
    bookings: bookings.map((b) => ({
      id: b.id,
      code: b.code,
      date: toIsoDate(b.date),
      period: b.period as PeriodValue,
      status: b.status,
      guests: b.guests,
      customerName: b.customer.name,
    })),
  };
}
