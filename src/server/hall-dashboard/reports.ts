import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { toIsoDate } from "@/lib/dates";
import { buildHallReport } from "@/lib/hall-dashboard/reports";
import { DashboardError, type Actor } from "./access";

/** H-12: a manager's yearly report over all their halls, or one of them. */
export async function getHallReport(actor: Actor, filter: { year: number; hallId?: string }) {
  if (actor.status !== "ACTIVE" || actor.role !== "HALL_MANAGER")
    throw new DashboardError("forbidden");
  const hallWhere: Prisma.HallWhereInput = { managerId: actor.id };
  if (filter.hallId) hallWhere.id = filter.hallId;
  const halls = await prisma.hall.findMany({ where: hallWhere, select: { id: true } });
  const bookings = await prisma.booking.findMany({
    where: {
      hallId: { in: halls.map((h) => h.id) },
      date: {
        gte: new Date(Date.UTC(filter.year, 0, 1)),
        lt: new Date(Date.UTC(filter.year + 1, 0, 1)),
      },
    },
    select: {
      hallId: true,
      date: true,
      status: true,
      total: true,
      cancelledBy: true,
      package: { select: { name: true } },
    },
  });
  return buildHallReport({
    year: filter.year,
    hallCount: halls.length,
    bookings: bookings.map((b) => ({
      hallId: b.hallId,
      date: toIsoDate(b.date),
      status: b.status,
      total: b.total,
      cancelledBy: b.cancelledBy,
      packageName: b.package?.name ?? null,
    })),
  });
}

/** Years that have bookings on the manager's halls, plus the current one. */
export async function reportYears(actor: Actor, currentYear: number) {
  const [first, last] = await Promise.all(
    (["asc", "desc"] as const).map((order) =>
      prisma.booking.findFirst({
        where: { hall: { managerId: actor.id } },
        orderBy: { date: order },
        select: { date: true },
      }),
    ),
  );
  const from = Math.min(first?.date.getUTCFullYear() ?? currentYear, currentYear);
  const to = Math.max(last?.date.getUTCFullYear() ?? currentYear, currentYear);
  return Array.from({ length: to - from + 1 }, (_, i) => to - i);
}
