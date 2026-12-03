import type { Metadata } from "next";
import Link from "next/link";
import { Banknote } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { runBookingTimeouts } from "@/server/bookings/service";
import { SETTLEMENT_FILTERS, listSettlements, type SettlementFilter } from "@/server/admin/finance";
import { listPayoutAccountRequests } from "@/server/admin/payout-accounts";
import { formatIban, maskIban } from "@/lib/admin/iban";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { StatCard } from "@/components/layout/stat-card";
import { Badge } from "@/components/ui/badge";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { BookingWhen, formatDateTime } from "@/components/hall-dashboard/booking-when";
import { Card } from "@/components/ui/card";
import { AdminActionDialog } from "@/components/admin/action-dialog";
import { TabLinks } from "@/components/admin/tab-links";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata: Metadata = { title: t.admin.payouts.title };
export const dynamic = "force-dynamic";

/** A-04: release each hall's share of the deposit, minus the platform commission. */
export default async function AdminPayoutsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const user = await requireRole(["ADMIN"]);
  const settings = await getSettings();
  const sp = await searchParams;
  const status = (SETTLEMENT_FILTERS as string[]).includes(sp.status ?? "")
    ? (sp.status as SettlementFilter)
    : "DUE";
  // Completes events that have passed so their payouts fall due.
  await runBookingTimeouts(settings);
  const [{ rows, counts, dueTotal }, accountRequests] = await Promise.all([
    listSettlements(user, { status }, settings),
    listPayoutAccountRequests(user),
  ]);
  const { digits } = settings;
  const p = t.admin.payouts;
  const c = t.admin.common;
  const b = t.admin.bookings;

  return (
    <>
      <PageHeader
        title={p.title}
        subtitle={fmt(p.subtitle, { timing: p.timing[settings.payoutTiming] })}
      />
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <StatCard label={p.dueTotal} value={formatMoney(dueTotal, settings.currency, digits)} />
      </div>
      {accountRequests.length > 0 && (
        <Card className="mb-8 flex flex-col gap-4 p-6" aria-labelledby="account-requests">
          <div>
            <h2 id="account-requests" className="text-lg font-semibold">
              {p.accountRequests}
            </h2>
            <p className="text-muted-foreground text-sm">{p.accountRequestsHint}</p>
          </div>
          <ul className="divide-border flex flex-col divide-y">
            {accountRequests.map((h) => {
              const requested = `${h.pendingPayoutAccountName ?? ""} (${formatIban(h.pendingIban!)})`;
              return (
                <li
                  key={h.id}
                  className="flex flex-wrap items-end justify-between gap-4 py-4"
                  data-testid={`account-request-${h.id}`}
                >
                  <dl className="grid gap-2 text-sm sm:grid-cols-3">
                    <div>
                      <dt className="text-muted-foreground">{c.hall}</dt>
                      <dd className="font-medium">{h.name}</dd>
                      <dd className="text-muted-foreground text-xs">{h.manager.name}</dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{p.currentAccount}</dt>
                      <dd>
                        {h.iban ? (
                          <>
                            {h.payoutAccountName}{" "}
                            <span className="font-mono text-xs" dir="ltr">
                              {maskIban(h.iban)}
                            </span>
                          </>
                        ) : (
                          p.noAccount
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{p.requestedAccount}</dt>
                      <dd>{h.pendingPayoutAccountName}</dd>
                      <dd className="font-mono text-xs" dir="ltr">
                        {formatIban(h.pendingIban!)}
                      </dd>
                      {h.payoutAccountRequestedAt && (
                        <dd className="text-muted-foreground text-xs">
                          {p.requestedAt}:{" "}
                          {formatDateTime(h.payoutAccountRequestedAt, digits, settings.timezone)}
                        </dd>
                      )}
                    </div>
                  </dl>
                  <div className="flex gap-2">
                    <AdminActionDialog
                      action="reviewPayoutAccount"
                      base={{ hallId: h.id, approve: true }}
                      trigger={p.approveAccount}
                      triggerVariant="primary"
                      triggerSrLabel={h.name}
                      title={fmt(p.approveAccountTitle, { hall: h.name })}
                      description={fmt(p.approveAccountHint, { account: requested })}
                      confirm={p.approveAccount}
                    />
                    <AdminActionDialog
                      action="reviewPayoutAccount"
                      base={{ hallId: h.id, approve: false }}
                      trigger={p.rejectAccount}
                      triggerSrLabel={h.name}
                      title={fmt(p.rejectAccountTitle, { hall: h.name })}
                      description={p.rejectAccountHint}
                      fields={[
                        {
                          name: "note",
                          label: p.rejectAccountNote,
                          kind: "textarea",
                          required: true,
                        },
                      ]}
                      confirm={p.rejectAccount}
                      confirmVariant="danger"
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
      <TabLinks
        label={c.filter}
        items={SETTLEMENT_FILTERS.map((f) => ({
          href: `/admin/payouts?status=${f}`,
          label: p.tabs[f],
          count: formatNumber(counts[f], digits),
          active: f === status,
        }))}
      />
      {rows.length === 0 ? (
        <EmptyState icon={<Banknote />} title={p.empty} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{c.booking}</TableHead>
              <TableHead>{c.when}</TableHead>
              <TableHead>{p.account}</TableHead>
              <TableHead>{p.retained}</TableHead>
              <TableHead>{p.commission}</TableHead>
              <TableHead>{p.payout}</TableHead>
              <TableHead>{c.status}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => {
              const money = (m: number) => formatMoney(m, r.currency, digits);
              const s = r.settlement;
              const state = s.releasable
                ? "releasable"
                : r.bucket === "RELEASED"
                  ? "released"
                  : s.reason;
              return (
                <TableRow key={r.id} data-testid={`payout-${r.code}`}>
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <Link
                        href={`/admin/bookings/${r.code}`}
                        className="text-primary font-mono text-sm font-semibold hover:underline"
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
                  <TableCell className="text-sm">
                    {r.hall.hasPayoutAccount ? (
                      <span className="flex flex-col">
                        <span>{r.hall.payoutAccountName}</span>
                        <span className="text-muted-foreground font-mono text-xs" dir="ltr">
                          {r.hall.ibanMasked}
                        </span>
                      </span>
                    ) : (
                      <Badge variant="pending">{b.noAccount}</Badge>
                    )}
                  </TableCell>
                  <TableCell>{money(r.finance.retained)}</TableCell>
                  <TableCell>{money(r.finance.commission)}</TableCell>
                  <TableCell className="font-semibold">
                    {money(r.finance.hallShare)}
                    {r.finance.payoutReceived > 0 && (
                      <span className="text-muted-foreground block text-xs font-normal">
                        {p.paid}: {money(r.finance.payoutReceived)}
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col items-start gap-2">
                      <Badge
                        variant={
                          state === "releasable"
                            ? "pending"
                            : state === "released"
                              ? "success"
                              : "neutral"
                        }
                      >
                        {t.admin.settlementState[state]}
                      </Badge>
                      {s.releasable && (
                        <AdminActionDialog
                          action="releasePayout"
                          base={{ bookingId: r.id }}
                          trigger={b.release}
                          triggerVariant="primary"
                          triggerSrLabel={r.code}
                          title={fmt(b.releaseTitle, { code: r.code })}
                          description={fmt(b.releaseHint, {
                            payout: money(s.payout),
                            commission: money(s.commission),
                            account: r.hall.hasPayoutAccount
                              ? `${r.hall.payoutAccountName} (${r.hall.ibanMasked})`
                              : b.noAccount,
                          })}
                          fields={[{ name: "reference", label: c.reference }]}
                          confirm={b.releaseConfirm}
                        />
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      )}
    </>
  );
}
