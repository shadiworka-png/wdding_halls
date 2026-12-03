import "server-only";
import type { BookingStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { toIsoDate } from "@/lib/dates";
import { canSeeCustomerPhone } from "@/lib/bookings/privacy";
import type { Settings } from "@/server/settings/defaults";
import { searchHalls } from "@/server/halls/search";

/** The customer's own bookings, newest first. */
export function getCustomerBookings(customerId: string) {
  return prisma.booking.findMany({
    where: { customerId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      code: true,
      date: true,
      period: true,
      status: true,
      total: true,
      depositAmount: true,
      currency: true,
      expiresAt: true,
      hall: { select: { name: true, slug: true, city: true, area: true } },
    },
  });
}

/** One booking of this customer (by code), with its lines and money trail. */
export function getCustomerBooking(customerId: string, code: string) {
  return prisma.booking.findFirst({
    where: { customerId, code },
    include: {
      hall: {
        select: { id: true, name: true, slug: true, city: true, area: true, managerId: true },
      },
      package: { select: { name: true } },
      services: { include: { service: { select: { name: true, priceType: true } } } },
      transactions: { orderBy: { createdAt: "asc" } },
    },
  });
}

export type CustomerBooking = NonNullable<Awaited<ReturnType<typeof getCustomerBooking>>>;

/** Everything the booking form needs about an APPROVED hall. */
export function getBookableHall(slug: string) {
  return prisma.hall.findFirst({
    where: { slug, status: "APPROVED" },
    select: {
      id: true,
      slug: true,
      name: true,
      city: true,
      area: true,
      capacityMin: true,
      capacityMax: true,
      pricing: { select: { period: true, dayType: true, price: true } },
      packages: {
        where: { active: true },
        orderBy: { price: "asc" },
        select: { id: true, name: true, description: true, price: true, maxGuests: true },
      },
      services: {
        where: { active: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, priceType: true, price: true },
      },
    },
  });
}

/** After a rejection (SPEC §4.2): approved halls in the same city that fit and are free that slot. */
export async function findSimilarHalls(
  booking: {
    hallId: string;
    date: Date;
    period: "MORNING" | "EVENING" | "FULL_DAY";
    guests: number;
  },
  city: string,
  settings: Pick<Settings, "weekendDays" | "seasons">,
  take = 4,
) {
  const result = await searchHalls(
    {
      city,
      date: toIsoDate(booking.date),
      period: booking.period,
      guests: booking.guests,
      types: [],
      amenities: [],
      sort: "recommended",
      page: 1,
    },
    settings,
    take + 1,
  );
  return result.items.filter((h) => h.id !== booking.hallId).slice(0, take);
}

/**
 * Bookings on the halls a hall user may see: a manager's own halls, or a
 * staff member's assigned halls. The customer's phone is included only once
 * the booking is confirmed (privacy rule).
 */
export async function getHallBookings(
  user: { id: string; role: string },
  filter: { status?: BookingStatus[] } = {},
) {
  const hallWhere: Prisma.HallWhereInput =
    user.role === "HALL_MANAGER"
      ? { managerId: user.id }
      : { staff: { some: { userId: user.id } } };
  const rows = await prisma.booking.findMany({
    where: { hall: hallWhere, ...(filter.status ? { status: { in: filter.status } } : {}) },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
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
      rejectionReason: true,
      cancelledBy: true,
      package: { select: { name: true } },
      services: { select: { quantity: true, service: { select: { name: true } } } },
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

export type HallBookingRow = Awaited<ReturnType<typeof getHallBookings>>[number];
