import type { Metadata } from "next";
import { Download } from "lucide-react";
import { t } from "@/lib/i18n";
import { formatDay, formatMoney, formatNumber } from "@/lib/format";
import { todayIn } from "@/lib/dates";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { getPlatformReport } from "@/server/admin/reports";
import { PageHeader } from "@/components/layout/page-header";
import { StatCard } from "@/components/layout/stat-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { PrintButton } from "@/components/hall-dashboard/print-button";
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata: Metadata = { title: t.admin.reports.title };
export const dynamic = "force-dynamic";

/** A-10: platform report for a year; CSV export and print / PDF. */
export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ year?: string }>;
}) {
  const user = await requireRole(["ADMIN"]);
  const settings = await getSettings();
  const currentYear = Number(todayIn(settings.timezone).slice(0, 4));
  const years = [currentYear + 1, currentYear, currentYear - 1, currentYear - 2];
  const asked = Number((await searchParams).year);
  const year = years.includes(asked) ? asked : currentYear;
  const report = await getPlatformReport(user, year, settings);
  const { digits } = settings;
  const r = t.admin.reports;
  const money = (m: number) => formatMoney(m, settings.currency, digits);
  const n = (v: number) => formatNumber(v, digits);
  const monthName = (m: number) =>
    formatDay(new Date(Date.UTC(year, m - 1, 1)), { month: "long" }, digits);

  return (
    <div className="flex flex-col gap-8">
      <PageHeader
        title={r.title}
        subtitle={r.subtitle}
        action={
          <div className="flex flex-wrap gap-2 print:hidden">
            <Button asChild variant="outline">
              <a href={`/admin/reports/export?year=${year}`}>
                <Download aria-hidden />
                {t.admin.common.exportCsv}
              </a>
            </Button>
            <PrintButton label={t.admin.common.print} />
          </div>
        }
      />
      <form method="get" className="flex flex-wrap items-end gap-3 print:hidden">
        <Field id="rep-year" label={r.year} className="min-w-40">
          <NativeSelect name="year" defaultValue={String(year)}>
            {years.map((y) => (
              <option key={y} value={y}>
                {formatNumber(y, "latn")}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Button type="submit" variant="outline">
          {r.show}
        </Button>
      </form>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={r.bookingValue} value={money(report.totals.bookingValue)} />
        <StatCard label={r.commission} value={money(report.totals.commission)} />
        <StatCard label={r.deposits} value={money(report.totals.deposits)} />
        <StatCard label={r.refunds} value={money(report.totals.refunds)} />
        <StatCard label={r.payouts} value={money(report.totals.payouts)} />
        <StatCard label={r.requests} value={n(report.totals.requests)} />
        <StatCard label={r.newCustomers} value={n(report.totals.newCustomers)} />
        <StatCard label={r.newManagers} value={n(report.totals.newManagers)} />
      </div>

      <Table>
        <caption className="sr-only">{r.monthsCaption}</caption>
        <TableHeader>
          <TableRow>
            <TableHead>{r.month}</TableHead>
            <TableHead>{r.requests}</TableHead>
            <TableHead>{r.bookingValue}</TableHead>
            <TableHead>{r.deposits}</TableHead>
            <TableHead>{r.refunds}</TableHead>
            <TableHead>{r.commission}</TableHead>
            <TableHead>{r.payouts}</TableHead>
            <TableHead>{r.newCustomers}</TableHead>
            <TableHead>{r.newManagers}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {report.months.map((m) => (
            <TableRow key={m.month}>
              <TableCell className="font-medium">{monthName(m.month)}</TableCell>
              <TableCell>{n(m.requests)}</TableCell>
              <TableCell>{money(m.bookingValue)}</TableCell>
              <TableCell>{money(m.deposits)}</TableCell>
              <TableCell>{money(m.refunds)}</TableCell>
              <TableCell>{money(m.commission)}</TableCell>
              <TableCell>{money(m.payouts)}</TableCell>
              <TableCell>{n(m.newCustomers)}</TableCell>
              <TableCell>{n(m.newManagers)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell className="font-semibold">{r.total}</TableCell>
            <TableCell>{n(report.totals.requests)}</TableCell>
            <TableCell>{money(report.totals.bookingValue)}</TableCell>
            <TableCell>{money(report.totals.deposits)}</TableCell>
            <TableCell>{money(report.totals.refunds)}</TableCell>
            <TableCell>{money(report.totals.commission)}</TableCell>
            <TableCell>{money(report.totals.payouts)}</TableCell>
            <TableCell>{n(report.totals.newCustomers)}</TableCell>
            <TableCell>{n(report.totals.newManagers)}</TableCell>
          </TableRow>
        </TableFooter>
      </Table>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>{r.topHalls}</CardTitle>
          </CardHeader>
          <CardContent>
            {report.topHalls.length === 0 ? (
              <p className="text-muted-foreground">{r.empty}</p>
            ) : (
              <ol className="flex flex-col gap-2 text-sm">
                {report.topHalls.map((h) => (
                  <li key={h.hallId} className="flex justify-between gap-3">
                    <span>{h.name}</span>
                    <span className="text-muted-foreground">
                      {n(h.bookings)} · {money(h.value)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{r.topAreas}</CardTitle>
          </CardHeader>
          <CardContent>
            {report.topAreas.length === 0 ? (
              <p className="text-muted-foreground">{r.empty}</p>
            ) : (
              <ol className="flex flex-col gap-2 text-sm">
                {report.topAreas.map((a) => (
                  <li key={`${a.city}-${a.area}`} className="flex justify-between gap-3">
                    <span>
                      {a.city}، {a.area}
                    </span>
                    <span className="text-muted-foreground">
                      {n(a.bookings)} · {money(a.value)}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle>{r.outcomes}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="flex flex-col gap-2 text-sm">
              {(["CONFIRMED", "CANCELLED", "REJECTED", "EXPIRED"] as const).map((k) => (
                <div key={k} className="flex justify-between gap-3">
                  <dt>{r.outcome[k]}</dt>
                  <dd className="font-semibold">{n(report.outcomes[k])}</dd>
                </div>
              ))}
            </dl>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
