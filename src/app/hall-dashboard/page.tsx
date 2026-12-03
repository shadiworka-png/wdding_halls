import type { Metadata } from "next";
import Link from "next/link";
import { Building2, CalendarDays, Plus } from "lucide-react";
import { t } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/format";
import { todayIn } from "@/lib/dates";
import { can } from "@/lib/hall-dashboard/permissions";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { runBookingTimeouts } from "@/server/bookings/service";
import { listDashboardHalls } from "@/server/hall-dashboard/access";
import { getOverview, monthRevenue } from "@/server/hall-dashboard/bookings";
import { getHallFinances } from "@/server/hall-dashboard/finance";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { StatCard } from "@/components/layout/stat-card";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { HallStatusBadge } from "@/components/halls/hall-status-badge";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { BookingWhen } from "@/components/hall-dashboard/booking-when";
import { Deadline } from "@/components/hall-dashboard/deadline";

export const metadata: Metadata = { title: t.dashboards.hallTitle };
export const dynamic = "force-dynamic";

/** Hall dashboard home (SPEC §5.6): what needs attention now, this week, and the money. */
export default async function HallDashboardPage() {
  const user = await requireRole(["HALL_MANAGER", "HALL_STAFF"]);
  const settings = await getSettings();
  const { digits } = settings;
  const isManager = user.role === "HALL_MANAGER";
  const halls = await listDashboardHalls(user);
  const now = new Date();
  for (const h of halls) await runBookingTimeouts(settings, now, { hallId: h.id });
  const today = todayIn(settings.timezone, now);

  const [overview, revenue, finances] = await Promise.all([
    getOverview(user, today),
    isManager ? monthRevenue(user, today) : null,
    isManager ? getHallFinances(user, {}, settings) : null,
  ]);
  const money = (m: number) => formatMoney(m, settings.currency, digits);
  const n = (v: number) => formatNumber(v, digits);

  const addButton = isManager ? (
    <Button asChild>
      <Link href="/hall-dashboard/halls/new">
        <Plus aria-hidden />
        {t.hallForm.addHall}
      </Link>
    </Button>
  ) : undefined;

  if (halls.length === 0) {
    return (
      <>
        <PageHeader title={t.dashboards.hallTitle} subtitle={t.dashboards.hallSubtitle} />
        <EmptyState
          icon={<Building2 />}
          title={t.dashboards.hallEmpty}
          description={t.dashboards.hallEmptyHint}
          action={addButton}
        />
      </>
    );
  }

  const o = t.hallDashboard.overview;
  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={t.dashboards.hallTitle}
        subtitle={isManager ? t.dashboards.hallSubtitle : o.staffNote}
        action={addButton}
      />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <StatCard label={o.statAwaiting} value={n(overview.awaitingCount)} />
        <StatCard label={o.statToday} value={n(overview.today.length)} />
        <StatCard label={o.statWeek} value={n(overview.week.length)} />
        {revenue && <StatCard label={o.statMonthRevenue} value={money(revenue.total)} />}
        {finances && <StatCard label={o.statHeld} value={money(finances.summary.heldByPlatform)} />}
        {finances && (
          <StatCard label={o.statBalances} value={money(finances.summary.balancesDue)} />
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>{o.awaitingTitle}</CardTitle>
            <Link
              href="/hall-dashboard/bookings?filter=action"
              className="text-primary text-sm font-medium underline-offset-4 hover:underline"
            >
              {o.viewAll}
            </Link>
          </CardHeader>
          <CardContent>
            {overview.awaiting.length === 0 ? (
              <p className="text-muted-foreground">{o.awaitingEmpty}</p>
            ) : (
              <ul className="divide-border flex flex-col divide-y">
                {overview.awaiting.map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="flex flex-col gap-1">
                      <Link
                        href={`/hall-dashboard/bookings/${b.code}`}
                        className="text-primary font-mono text-sm font-semibold underline-offset-4 hover:underline"
                        dir="ltr"
                      >
                        {b.code}
                      </Link>
                      <span className="text-sm">{b.hall.name}</span>
                      <BookingWhen date={b.date} period={b.period} digits={digits} />
                    </div>
                    {b.confirmDeadline && (
                      <Deadline at={b.confirmDeadline} digits={digits} now={now} />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex-row items-center justify-between">
            <CardTitle>{o.weekTitle}</CardTitle>
            <Link
              href="/hall-dashboard/calendar"
              className="text-primary inline-flex items-center gap-1 text-sm font-medium underline-offset-4 hover:underline"
            >
              <CalendarDays className="size-4" aria-hidden />
              {o.calendar}
            </Link>
          </CardHeader>
          <CardContent>
            {overview.week.length === 0 ? (
              <p className="text-muted-foreground">{o.weekEmpty}</p>
            ) : (
              <ul className="divide-border flex flex-col divide-y">
                {overview.week.map((b) => (
                  <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div className="flex flex-col gap-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/hall-dashboard/bookings/${b.code}`}
                          className="text-primary font-mono text-sm font-semibold underline-offset-4 hover:underline"
                          dir="ltr"
                        >
                          {b.code}
                        </Link>
                        {overview.today.some((x) => x.id === b.id) && (
                          <Badge variant="primary">{o.todayBadge}</Badge>
                        )}
                      </span>
                      <span className="text-sm">
                        {b.hall.name} · {b.customer.name}
                      </span>
                      <BookingWhen date={b.date} period={b.period} digits={digits} />
                    </div>
                    <BookingStatusBadge status={b.status} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      <section aria-labelledby="my-halls" className="flex flex-col gap-4">
        <h2 id="my-halls" className="text-xl font-semibold">
          {o.hallsTitle}
        </h2>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.dashboards.hallName}</TableHead>
              <TableHead>{t.home.city}</TableHead>
              <TableHead>{t.dashboards.hallStatus}</TableHead>
              <TableHead>
                <span className="sr-only">{t.hallForm.manage}</span>
              </TableHead>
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
                      <span className="text-status-pending text-xs">{t.hallForm.pendingTitle}</span>
                    )}
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {can(h.access, "editHall") && (
                      <>
                        <Link
                          href={`/hall-dashboard/halls/${h.id}`}
                          className="text-primary font-medium underline-offset-4 hover:underline"
                        >
                          {t.hallForm.manage}
                          <span className="sr-only"> {h.name}</span>
                        </Link>
                        <Link
                          href={`/hall-dashboard/halls/${h.id}/catalog`}
                          className="text-primary font-medium underline-offset-4 hover:underline"
                        >
                          {o.catalog}
                          <span className="sr-only"> {h.name}</span>
                        </Link>
                      </>
                    )}
                    <Link
                      href={`/hall-dashboard/calendar?hall=${h.id}`}
                      className="text-primary font-medium underline-offset-4 hover:underline"
                    >
                      {o.calendar}
                      <span className="sr-only"> {h.name}</span>
                    </Link>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </section>
    </div>
  );
}
