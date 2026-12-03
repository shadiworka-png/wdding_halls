import "server-only";
import type { BookingStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { addDays, parseIsoDate, type IsoDate } from "@/lib/dates";
import { canSeeCustomerPhone } from "@/lib/bookings/privacy";
import { ACTIVE_BOOKING_STATUSES, BOOKING_STATUSES } from "@/lib/bookings/state-machine";
import { bookingFinance, canRecordBalance } from "@/lib/hall-dashboard/finance";
import { can, hallAccessFor } from "@/lib/hall-dashboard/permissions";
import type { BookingFilter, BookingFilterKey } from "@/lib/validation/hall-dashboard";
import type { Settings } from "@/server/settings/defaults";
import { hallScope, type Actor } from "./access";

/** Status / date conditions behind each list filter (H-08). */
export function filterWhere(key: BookingFilterKey, today: IsoDate): Prisma.BookingWhereInput {
  switch (key) {
    case "action":
      return { status: "AWAITING_HALL_CONFIRMATION" };
    case "upcoming":
      return { status: { in: [...ACTIVE_BOOKING_STATUSES] }, date: { gte: parseIsoDate(today)! } };
    case "all":
      return {};
    default:
      return (BOOKING_STATUSES as readonly string[]).includes(key)
        ? { status: key as BookingStatus }
        : {};
  }
}

/**
 * Bookings on the halls this user works on, filtered by status, hall and
 * event date range. The customer's phone is included only once confirmed.
 */
export async function listHallBookings(actor: Actor, filter: BookingFilter, today: IsoDate) {
  const where: Prisma.BookingWhereInput = {
    hall: { ...hallScope(actor), ...(filter.hall ? { id: filter.hall } : {}) },
    ...filterWhere(filter.filter, today),
  };
  if (filter.from || filter.to) {
    const date: Prisma.DateTimeFilter = {
      ...((where.date as Prisma.DateTimeFilter | undefined) ?? {}),
    };
    if (filter.from) {
      const from = parseIsoDate(filter.from)!;
      date.gte = date.gte && (date.gte as Date) > from ? date.gte : from;
    }
    if (filter.to) date.lte = parseIsoDate(filter.to)!;
    where.date = date;
  }
  const rows = await prisma.booking.findMany({
    where,
    orderBy: [{ date: filter.filter === "all" ? "desc" : "asc" }, { createdAt: "asc" }],
    take: 200,
    select: {
      id: true,
      code: true,
      date: true,
      period: true,
      guests: true,
      status: true,
      total: true,
      depositAmount: true,
      balanceAmount: true,
      currency: true,
      confirmDeadline: true,
      cancelledBy: true,
      package: { select: { name: true } },
      hall: { select: { id: true, name: true, managerId: true } },
      customer: { select: { name: true, phone: true } },
    },
  });
  return rows.map(({ customer, ...b }) => ({
    ...b,
    customerName: customer.name,
    customerPhone: canSeeCustomerPhone(b.status) ? customer.phone : null,
  }));
}

export type HallBookingListRow = Awaited<ReturnType<typeof listHallBookings>>[number];

/** One booking (by code) on a hall this user works on, or null. */
export async function getHallBookingDetail(
  actor: Actor,
  code: string,
  settings: Pick<Settings, "payoutTiming">,
) {
  const b = await prisma.booking.findFirst({
    where: { code, hall: hallScope(actor) },
    include: {
      hall: {
        select: {
          id: true,
          name: true,
          managerId: true,
          staff: { where: { userId: actor.id }, select: { userId: true, canBlockDates: true } },
        },
      },
      customer: { select: { name: true, phone: true } },
      package: { select: { name: true, includedItems: true } },
      services: { include: { service: { select: { name: true, priceType: true } } } },
      transactions: { orderBy: { createdAt: "asc" } },
    },
  });
  if (!b) return null;
  const access = hallAccessFor(actor, b.hall, b.hall.staff[0]);
  if (!access) return null;
  const { customer, transactions, ...booking } = b;
  const seesMoney = can(access, "viewFinances");
  return {
    booking,
    access,
    customerName: customer.name,
    customerPhone: canSeeCustomerPhone(b.status) ? customer.phone : null,
    transactions: seesMoney ? transactions : [],
    finance: seesMoney ? bookingFinance(b, transactions, settings.payoutTiming) : null,
    canRecordBalance: can(access, "recordBalance") && canRecordBalance(b),
  };
}

/** H-08 + dashboard: counts and short lists for the overview page. */
export async function getOverview(actor: Actor, today: IsoDate) {
  const scope = { hall: hallScope(actor) };
  const select = {
    id: true,
    code: true,
    date: true,
    period: true,
    status: true,
    guests: true,
    confirmDeadline: true,
    hall: { select: { name: true } },
    customer: { select: { name: true } },
  } as const;
  const todayDate = parseIsoDate(today)!;
  const weekEnd = parseIsoDate(addDays(today, 6))!;
  const [awaiting, week, awaitingCount] = await Promise.all([
    prisma.booking.findMany({
      where: { ...scope, status: "AWAITING_HALL_CONFIRMATION" },
      orderBy: { confirmDeadline: "asc" },
      take: 5,
      select,
    }),
    prisma.booking.findMany({
      where: {
        ...scope,
        status: { in: ["CONFIRMED", "AWAITING_HALL_CONFIRMATION"] },
        date: { gte: todayDate, lte: weekEnd },
      },
      orderBy: [{ date: "asc" }, { period: "asc" }],
      take: 50,
      select,
    }),
    prisma.booking.count({ where: { ...scope, status: "AWAITING_HALL_CONFIRMATION" } }),
  ]);
  return {
    awaiting,
    awaitingCount,
    today: week.filter((b) => b.date.getTime() === todayDate.getTime()),
    week,
  };
}

/** Manager overview money: value of this month's confirmed events. */
export async function monthRevenue(actor: Actor, today: IsoDate) {
  const start = parseIsoDate(`${today.slice(0, 7)}-01`)!;
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  const agg = await prisma.booking.aggregate({
    where: {
      hall: { managerId: actor.id },
      status: { in: ["CONFIRMED", "COMPLETED"] },
      date: { gte: start, lt: end },
    },
    _sum: { total: true },
    _count: true,
  });
  return { total: agg._sum.total ?? 0, count: agg._count };
}
