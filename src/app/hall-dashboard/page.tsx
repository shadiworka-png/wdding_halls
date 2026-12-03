import type { Metadata } from "next";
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
import { Badge } from "@/components/ui/badge";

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
    select: { id: true, name: true, city: true, area: true, status: true },
  });

  return (
    <>
      <PageHeader title={t.dashboards.hallTitle} subtitle={t.dashboards.hallSubtitle} />
      {halls.length === 0 ? (
        <EmptyState
          icon={<Building2 />}
          title={t.dashboards.hallEmpty}
          description={t.dashboards.hallEmptyHint}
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
              </TableRow>
            </TableHeader>
            <TableBody>
              {halls.map((h) => (
                <TableRow key={h.id}>
                  <TableCell className="font-medium">{h.name}</TableCell>
                  <TableCell>
                    {h.city}، {h.area}
                  </TableCell>
                  <TableCell>
                    <Badge variant={h.status === "APPROVED" ? "success" : "neutral"}>
                      {t.hallStatus[h.status]}
                    </Badge>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </>
  );
}
