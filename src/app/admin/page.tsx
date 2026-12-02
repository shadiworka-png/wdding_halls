import type { Metadata } from "next";
import { ClipboardCheck } from "lucide-react";
import { t } from "@/lib/i18n";
import { prisma } from "@/lib/prisma";
import { formatNumber } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { StatCard } from "@/components/layout/stat-card";

export const metadata: Metadata = { title: t.dashboards.adminTitle };

export default async function AdminPage() {
  await requireRole(["ADMIN"]);
  const [settings, halls, users, bookings] = await Promise.all([
    getSettings(),
    prisma.hall.count({ where: { status: "APPROVED" } }),
    prisma.user.count(),
    prisma.booking.count(),
  ]);
  return (
    <>
      <PageHeader title={t.dashboards.adminTitle} subtitle={t.dashboards.adminSubtitle} />
      <div className="mb-8 grid gap-4 sm:grid-cols-3">
        <StatCard label={t.dashboards.statHalls} value={formatNumber(halls, settings.digits)} />
        <StatCard label={t.dashboards.statUsers} value={formatNumber(users, settings.digits)} />
        <StatCard
          label={t.dashboards.statBookings}
          value={formatNumber(bookings, settings.digits)}
        />
      </div>
      <EmptyState
        icon={<ClipboardCheck />}
        title={t.dashboards.adminEmpty}
        description={t.dashboards.adminEmptyHint}
      />
    </>
  );
}
