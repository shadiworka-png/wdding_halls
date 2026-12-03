import "server-only";
import type { BookingStatus, Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { assertAdmin, type AdminActor } from "./errors";

/** A-03 / A-10: every booking on the platform, searchable, newest first. */
export const BOOKING_PAGE_SIZE = 50;

export async function listAdminBookings(
  actor: AdminActor,
  filter: { q?: string; status?: BookingStatus; page?: number },
) {
  assertAdmin(actor);
  const where: Prisma.BookingWhereInput = {};
  if (filter.status) where.status = filter.status;
  const q = filter.q?.trim();
  if (q)
    where.OR = [
      { code: { contains: q.toUpperCase() } },
      { customer: { name: { contains: q, mode: "insensitive" } } },
      { hall: { name: { contains: q, mode: "insensitive" } } },
    ];
  const page = Math.max(1, filter.page ?? 1);
  const [rows, total] = await Promise.all([
    prisma.booking.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * BOOKING_PAGE_SIZE,
      take: BOOKING_PAGE_SIZE,
      select: {
        id: true,
        code: true,
        date: true,
        period: true,
        status: true,
        total: true,
        depositAmount: true,
        currency: true,
        customer: { select: { name: true } },
        hall: { select: { name: true } },
        _count: { select: { disputes: { where: { status: "OPEN" } } } },
      },
    }),
    prisma.booking.count({ where }),
  ]);
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / BOOKING_PAGE_SIZE)) };
}
