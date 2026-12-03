import type { Metadata } from "next";
import Link from "next/link";
import { Banknote, ClipboardCheck } from "lucide-react";
import { Prisma } from "@prisma/client";
import { Button } from "@/components/ui/button";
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
  const [settings, halls, users, bookings, underReview, pendingChanges] = await Promise.all([
    getSettings(),
    prisma.hall.count({ where: { status: "APPROVED" } }),
    prisma.user.count(),
    prisma.booking.count(),
    prisma.hall.count({ where: { status: "UNDER_REVIEW" } }),
    prisma.hall.count({ where: { pendingChanges: { not: Prisma.DbNull } } }),
  ]);
  return (
    <>
      <PageHeader
        title={t.dashboards.adminTitle}
        subtitle={t.dashboards.adminSubtitle}
        action={
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href="/admin/transactions">
                <Banknote aria-hidden />
                {t.adminMoney.title}
              </Link>
            </Button>
            <Button asChild>
              <Link href="/admin/halls">
                <ClipboardCheck aria-hidden />
                {t.adminHalls.queueLink}
              </Link>
            </Button>
          </div>
        }
      />
      <div className="mb-4 grid gap-4 sm:grid-cols-2">
        <Link
          href="/admin/halls?status=UNDER_REVIEW"
          className="rounded-lg focus-visible:outline-2"
        >
          <StatCard
            label={t.dashboards.statUnderReview}
            value={formatNumber(underReview, settings.digits)}
          />
        </Link>
        <Link
          href="/admin/halls?status=PENDING_CHANGES"
          className="rounded-lg focus-visible:outline-2"
        >
          <StatCard
            label={t.dashboards.statPendingChanges}
            value={formatNumber(pendingChanges, settings.digits)}
          />
        </Link>
      </div>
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
