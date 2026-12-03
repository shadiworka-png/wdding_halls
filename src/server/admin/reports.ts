import "server-only";
import { prisma } from "@/lib/prisma";
import { toIsoDate } from "@/lib/dates";
import { buildPlatformReport } from "@/lib/admin/reports";
import type { Settings } from "@/server/settings/defaults";
import { assertAdmin, type AdminActor } from "./errors";

/** A-10: the platform report for one year (see lib/admin/reports.ts for the definitions). */
export async function getPlatformReport(
  actor: AdminActor,
  year: number,
  settings: Pick<Settings, "timezone">,
) {
  assertAdmin(actor);
  // A day of margin on each side covers the platform time zone.
  const from = new Date(Date.UTC(year, 0, 1) - 86_400_000);
  const to = new Date(Date.UTC(year + 1, 0, 1) + 86_400_000);
  const [bookings, txns, users] = await Promise.all([
    prisma.booking.findMany({
      where: {
        OR: [
          { createdAt: { gte: from, lt: to } },
          { date: { gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) } },
        ],
      },
      select: {
        createdAt: true,
        date: true,
        status: true,
        total: true,
        hall: { select: { id: true, name: true, city: true, area: true } },
      },
    }),
    prisma.transaction.findMany({
      where: { createdAt: { gte: from, lt: to }, status: "SUCCEEDED" },
      select: { createdAt: true, type: true, status: true, amount: true },
    }),
    prisma.user.findMany({
      where: { createdAt: { gte: from, lt: to } },
      select: { createdAt: true, role: true },
    }),
  ]);
  return buildPlatformReport({
    year,
    timezone: settings.timezone,
    bookings: bookings.map((b) => ({
      createdAt: b.createdAt,
      date: toIsoDate(b.date),
      status: b.status,
      total: b.total,
      hallId: b.hall.id,
      hallName: b.hall.name,
      city: b.hall.city,
      area: b.hall.area,
    })),
    txns,
    users,
  });
}
