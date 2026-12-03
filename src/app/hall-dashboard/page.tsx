import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck, Plus } from "lucide-react";
import { Building2 } from "lucide-react";
import { t } from "@/lib/i18n";
import { prisma } from "@/lib/prisma";
import { formatNumber } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { StatCard } from "@/components/layout/stat-card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { HallStatusBadge } from "@/components/halls/hall-status-badge";

export const metadata: Metadata = { title: t.dashboards.hallTitle };

export default async function HallDashboardPage() {
  const user = await requireRole(["HALL_MANAGER", "HALL_STAFF"]);
  const settings = await getSettings();
  // A manager sees only their own halls; staff only halls they are assigned to.
  const halls = await prisma.hall.findMany({
    where:
      user.role === "HALL_MANAGER"
        ? { managerId: user.id }
        : { staff: { some: { userId: user.id } } },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, city: true, area: true, status: true, pendingChanges: true },
  });

  const isManager = user.role === "HALL_MANAGER";
  const addButton = isManager ? (
    <Button asChild>
      <Link href="/hall-dashboard/halls/new">
        <Plus aria-hidden />
        {t.hallForm.addHall}
      </Link>
    </Button>
  ) : undefined;
  const awaiting = await prisma.booking.count({
    where: {
      status: "AWAITING_HALL_CONFIRMATION",
      hall: isManager ? { managerId: user.id } : { staff: { some: { userId: user.id } } },
    },
  });
  const headerActions = (
    <div className="flex flex-wrap gap-2">
      <Button asChild variant="outline">
        <Link href={`/hall-dashboard/bookings${awaiting > 0 ? "?filter=action" : ""}`}>
          <CalendarCheck aria-hidden />
          {t.booking.bookingsLink}
          {awaiting > 0 && ` (${formatNumber(awaiting, settings.digits)})`}
        </Link>
      </Button>
      {addButton}
    </div>
  );

  return (
    <>
      <PageHeader
        title={t.dashboards.hallTitle}
        subtitle={t.dashboards.hallSubtitle}
        action={halls.length > 0 ? headerActions : undefined}
      />
      {halls.length === 0 ? (
        <EmptyState
          icon={<Building2 />}
          title={t.dashboards.hallEmpty}
          description={t.dashboards.hallEmptyHint}
          action={addButton}
        />
      ) : (
        <div className="flex flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatCard
              label={t.dashboards.hallCount}
              value={formatNumber(halls.length, settings.digits)}
            />
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t.dashboards.hallName}</TableHead>
                <TableHead>{t.home.city}</TableHead>
                <TableHead>{t.dashboards.hallStatus}</TableHead>
                {isManager && (
                  <TableHead>
                    <span className="sr-only">{t.hallForm.manage}</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {halls.map((h) => (
                <TableRow key={h.id}>
                  <TableCell className="font-medium">{h.name}</TableCell>
                  <TableCell>{h.city ? `${h.city}، ${h.area}` : "—"}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-2">
                      <HallStatusBadge status={h.status} />
                      {h.pendingChanges !== null && (
                        <span className="text-status-pending text-xs">
                          {t.hallForm.pendingTitle}
                        </span>
                      )}
                    </div>
                  </TableCell>
                  {isManager && (
                    <TableCell>
                      <Link
                        href={`/hall-dashboard/halls/${h.id}`}
                        className="text-primary font-medium underline-offset-4 hover:underline"
                      >
                        {t.hallForm.manage}
                        <span className="sr-only"> {h.name}</span>
                      </Link>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
