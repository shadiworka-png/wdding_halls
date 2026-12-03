import type { Metadata } from "next";
import Link from "next/link";
import { Banknote, Download } from "lucide-react";
import { t } from "@/lib/i18n";
import { formatMoney } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { runBookingTimeouts } from "@/server/bookings/service";
import { listDashboardHalls } from "@/server/hall-dashboard/access";
import { getHallFinances, listPayoutAccounts } from "@/server/hall-dashboard/finance";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PayoutAccountForm } from "@/components/hall-dashboard/payout-account-form";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { StatCard } from "@/components/layout/stat-card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { BookingWhen } from "@/components/hall-dashboard/booking-when";
import { BalanceBadge, PayoutBadge } from "@/components/hall-dashboard/finance-badges";
import { HallSelect } from "@/components/hall-dashboard/hall-select";
import { RecordBalanceDialog } from "@/components/hall-dashboard/record-balance-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata: Metadata = { title: t.hallDashboard.finances.title };
export const dynamic = "force-dynamic";

/** H-09 / H-10: deposits held, commission, payouts and balances, per booking. Managers only. */
export default async function HallFinancesPage({
  searchParams,
}: {
  searchParams: Promise<{ hall?: string }>;
}) {
  const user = await requireRole(["HALL_MANAGER"]);
  const settings = await getSettings();
  const sp = await searchParams;
  const halls = await listDashboardHalls(user);
  const hallId = halls.some((h) => h.id === sp.hall) ? sp.hall : undefined;
  const now = new Date();
  for (const h of halls) await runBookingTimeouts(settings, now, { hallId: h.id });
  const { rows, summary } = await getHallFinances(user, { hallId }, settings);
  const accounts = await listPayoutAccounts(user);
  const { digits } = settings;
  const money = (m: number) => formatMoney(m, settings.currency, digits);
  const f = t.hallDashboard.finances;

  return (
    <>
      <PageHeader
        title={f.title}
        subtitle={f.subtitle}
        action={
          <Button asChild variant="outline">
            <a
              href={`/hall-dashboard/reports/export?type=finances${hallId ? `&hall=${hallId}` : ""}`}
            >
              <Download aria-hidden />
              {f.export}
            </a>
          </Button>
        }
      />
      <p className="text-muted-foreground mb-6 text-sm">{f.timing[settings.payoutTiming]}</p>

      {halls.length > 1 && (
        <form method="get" className="mb-6 flex flex-wrap items-end gap-3">
          <Field id="fin-hall" label={f.hall} className="min-w-64">
            <HallSelect id="fin-hall" halls={halls} value={hallId} allLabel={f.allHalls} />
          </Field>
          <Button type="submit" variant="outline">
            {f.show}
          </Button>
        </form>
      )}

      <div className="mb-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label={f.held} value={money(summary.heldByPlatform)} />
        <StatCard label={f.payoutsDue} value={money(summary.payoutsDue)} />
        <StatCard label={f.payoutsHeld} value={money(summary.payoutsHeld)} />
        <StatCard label={f.payoutsReceived} value={money(summary.payoutsReceived)} />
        <StatCard label={f.commission} value={money(summary.commission)} />
        <StatCard label={f.refunded} value={money(summary.refunded)} />
        <StatCard label={f.balancesDue} value={money(summary.balancesDue)} />
        <StatCard label={f.balancesCollected} value={money(summary.balancesCollected)} />
      </div>

      {accounts.length > 0 && (
        <Card className="mb-8">
          <CardHeader>
            <CardTitle>{t.payoutAccount.title}</CardTitle>
            <p className="text-muted-foreground text-sm">{t.payoutAccount.hint}</p>
          </CardHeader>
          <CardContent className="divide-border flex flex-col divide-y [&>*]:py-4 [&>*:first-child]:pt-0">
            {accounts.map((a) => (
              <PayoutAccountForm
                key={a.id}
                hallId={a.id}
                hallName={a.name}
                accountName={a.accountName}
                iban={a.iban}
                pendingAccountName={a.pendingAccountName}
                pendingIban={a.pendingIban}
              />
            ))}
          </CardContent>
        </Card>
      )}

      {rows.length === 0 ? (
        <EmptyState icon={<Banknote />} title={f.empty} description={f.emptyHint} />
      ) : (
        <Table>
          <caption className="sr-only">{f.tableCaption}</caption>
          <TableHeader>
            <TableRow>
              <TableHead>{f.col.booking}</TableHead>
              <TableHead>{f.col.date}</TableHead>
              <TableHead>{f.col.total}</TableHead>
              <TableHead>{f.col.deposit}</TableHead>
              <TableHead>{f.col.refunded}</TableHead>
              <TableHead>{f.col.commission}</TableHead>
              <TableHead>{f.col.hallShare}</TableHead>
              <TableHead>{f.col.payout}</TableHead>
              <TableHead>{f.col.balance}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id} data-testid={`finance-${r.code}`}>
                <TableCell>
                  <div className="flex flex-col gap-1">
                    <Link
                      href={`/hall-dashboard/bookings/${r.code}`}
                      className="text-primary font-mono text-sm font-semibold underline-offset-4 hover:underline"
                      dir="ltr"
                    >
                      {r.code}
                    </Link>
                    <span className="text-xs">{r.hall.name}</span>
                    <BookingStatusBadge status={r.status} />
                  </div>
                </TableCell>
                <TableCell className="min-w-40">
                  <BookingWhen date={r.date} period={r.period} digits={digits} />
                </TableCell>
                <TableCell>{money(r.total)}</TableCell>
                <TableCell>{money(r.finance.depositPaid)}</TableCell>
                <TableCell>{money(r.finance.refunded)}</TableCell>
                <TableCell>{money(r.finance.commission)}</TableCell>
                <TableCell>{money(r.finance.hallShare)}</TableCell>
                <TableCell>
                  <PayoutBadge state={r.finance.payoutState} />
                </TableCell>
                <TableCell>
                  <div className="flex flex-col items-start gap-1">
                    <span>{money(r.finance.balanceAmount)}</span>
                    <BalanceBadge state={r.finance.balanceState} />
                    {r.canRecordBalance && (
                      <RecordBalanceDialog
                        bookingId={r.id}
                        code={r.code}
                        amount={money(r.balanceAmount)}
                      />
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}
