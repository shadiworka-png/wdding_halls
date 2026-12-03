import type { Metadata } from "next";
import { BarChart3, Download } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatDay, formatMoney, formatNumber } from "@/lib/format";
import { todayIn } from "@/lib/dates";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { listDashboardHalls } from "@/server/hall-dashboard/access";
import { getHallReport, reportYears } from "@/server/hall-dashboard/reports";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { StatCard } from "@/components/layout/stat-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { HallSelect } from "@/components/hall-dashboard/hall-select";
import { PrintButton } from "@/components/hall-dashboard/print-button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata: Metadata = { title: t.hallDashboard.reports.title };
export const dynamic = "force-dynamic";

/** H-12: occupancy, revenue per month, top packages and cancellations; CSV and print/PDF. */
export default async function HallReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string; hall?: string }>;
}) {
  const user = await requireRole(["HALL_MANAGER"]);
  const settings = await getSettings();
  const sp = await searchParams;
  const { digits } = settings;
  const r_ = t.hallDashboard.reports;
  const halls = await listDashboardHalls(user);
  if (halls.length === 0) {
    return (
      <>
        <PageHeader title={r_.title} subtitle={r_.subtitle} />
        <EmptyState icon={<BarChart3 />} title={t.dashboards.hallEmpty} />
      </>
    );
  }
  const currentYear = Number(todayIn(settings.timezone).slice(0, 4));
  const years = await reportYears(user, currentYear);
  const year = years.includes(Number(sp.year)) ? Number(sp.year) : currentYear;
  const hall = halls.find((h) => h.id === sp.hall);
  const report = await getHallReport(user, { year, hallId: hall?.id });

  const money = (m: number) => formatMoney(m, settings.currency, digits);
  const n = (v: number) => formatNumber(v, digits);
  const pct = (v: number) => fmt(r_.percent, { n: formatNumber(v, digits) });
  const monthName = (m: number) =>
    formatDay(new Date(Date.UTC(year, m - 1, 1)), { month: "long" }, digits);
  const exportHref = `/hall-dashboard/reports/export?type=report&year=${year}${hall ? `&hall=${hall.id}` : ""}`;

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={r_.title}
        subtitle={r_.subtitle}
        action={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button asChild variant="outline">
              <a href={exportHref}>
                <Download aria-hidden />
                {r_.exportExcel}
              </a>
            </Button>
            <PrintButton label={r_.print} />
          </div>
        }
      />
      <p className="hidden text-lg font-semibold print:block">
        {fmt(r_.printedFor, { year: String(year), scope: hall?.name ?? r_.allHalls })}
      </p>

      <form method="get" className="flex flex-wrap items-end gap-3 print:hidden">
        <Field id="rep-year" label={r_.year}>
          <NativeSelect name="year" defaultValue={String(year)}>
            {years.map((y) => (
              <option key={y} value={y}>
                {formatNumber(y, digits).replace(/[,٬]/g, "")}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field id="rep-hall" label={r_.hall} className="min-w-64">
          <HallSelect id="rep-hall" halls={halls} value={hall?.id} allLabel={r_.allHalls} />
        </Field>
        <Button type="submit" variant="outline">
          {r_.show}
        </Button>
      </form>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={r_.bookings} value={n(report.totals.bookings)} />
        <StatCard label={r_.occupancy} value={pct(report.totals.occupancy)} />
        <StatCard label={r_.revenue} value={money(report.totals.revenue)} />
        <StatCard label={r_.cancelled} value={n(report.totals.cancelled)} />
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{r_.monthly}</CardTitle>
          <p className="text-muted-foreground text-sm">{r_.occupancyNote}</p>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{r_.month}</TableHead>
                <TableHead>{r_.bookings}</TableHead>
                <TableHead>{r_.bookedDays}</TableHead>
                <TableHead>{r_.occupancy}</TableHead>
                <TableHead>{r_.revenue}</TableHead>
                <TableHead>{r_.cancelled}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.months.map((m) => (
                <TableRow key={m.month}>
                  <TableCell className="font-medium">{monthName(m.month)}</TableCell>
                  <TableCell>{n(m.bookings)}</TableCell>
                  <TableCell>{n(m.bookedDays)}</TableCell>
                  <TableCell>
                    <span className="flex items-center gap-2">
                      <span
                        aria-hidden
                        className="bg-primary/70 inline-block h-2 rounded-full"
                        style={{ width: `${Math.min(100, m.occupancy) * 0.8}px` }}
                      />
                      {pct(m.occupancy)}
                    </span>
                  </TableCell>
                  <TableCell>{money(m.revenue)}</TableCell>
                  <TableCell>{n(m.cancelled)}</TableCell>
                </TableRow>
              ))}
              <TableRow className="font-semibold">
                <TableCell>{r_.total}</TableCell>
                <TableCell>{n(report.totals.bookings)}</TableCell>
                <TableCell>{n(report.totals.bookedDays)}</TableCell>
                <TableCell>{pct(report.totals.occupancy)}</TableCell>
                <TableCell>{money(report.totals.revenue)}</TableCell>
                <TableCell>{n(report.totals.cancelled)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{r_.topPackages}</CardTitle>
          </CardHeader>
          <CardContent>
            {report.topPackages.length === 0 ? (
              <p className="text-muted-foreground text-sm">{r_.noPackages}</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{r_.package}</TableHead>
                    <TableHead>{r_.bookings}</TableHead>
                    <TableHead>{r_.revenue}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.topPackages.map((p) => (
                    <TableRow key={p.name}>
                      <TableCell className="font-medium">{p.name}</TableCell>
                      <TableCell>{n(p.bookings)}</TableCell>
                      <TableCell>{money(p.revenue)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{r_.cancellations}</CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{r_.reason}</TableHead>
                  <TableHead>{r_.count}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(Object.keys(r_.cancelReasons) as (keyof typeof r_.cancelReasons)[]).map((k) => (
                  <TableRow key={k}>
                    <TableCell>{r_.cancelReasons[k]}</TableCell>
                    <TableCell>{n(report.cancellations[k])}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
