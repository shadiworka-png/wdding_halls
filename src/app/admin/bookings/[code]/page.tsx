import type { Metadata } from "next";
import { BookingChat } from "@/components/engagement/booking-chat";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/format";
import { maxExtraRefund } from "@/lib/admin/settlement";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { cancellationPreview, runBookingTimeouts } from "@/server/bookings/service";
import { getAdminBooking } from "@/server/admin/finance";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { BookingWhen, formatDateTime } from "@/components/hall-dashboard/booking-when";
import { AdminActionDialog } from "@/components/admin/action-dialog";
import { auditActionLabel, auditJson } from "@/components/admin/audit-label";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: fmt(t.admin.bookings.detail, { code: (await params).code }) };
}

/** A-03 / A-04 / A-05: one booking as the platform sees it, with the admin's money actions. */
export default async function AdminBookingPage({ params }: Props) {
  const user = await requireRole(["ADMIN"]);
  const [{ code }, settings] = await Promise.all([params, getSettings()]);
  const first = await getAdminBooking(user, code, settings);
  if (!first) notFound();
  await runBookingTimeouts(settings, new Date(), { bookingId: first.raw.id });
  const data = (await getAdminBooking(user, code, settings))!;
  const { booking: b, raw, txns, disputes, audit } = data;
  const { digits, timezone } = settings;
  const money = (m: number) => formatMoney(m, b.currency, digits);
  const time = (d: Date) => formatDateTime(d, digits, timezone);
  const a = t.admin.bookings;
  const c = t.admin.common;
  const f = b.finance;

  const quote = cancellationPreview(
    user,
    { ...raw, customerId: raw.customer.id, hall: { managerId: raw.hall.managerId } },
    settings,
  );
  const canCancel = quote?.allowed === true;
  const extraMax = maxExtraRefund(f);

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/admin/bookings"
        className="text-muted-foreground hover:text-foreground inline-flex w-fit items-center gap-1 text-sm"
      >
        <ChevronRight className="size-4" aria-hidden />
        {a.title}
      </Link>
      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold">{fmt(a.detail, { code: b.code })}</h1>
        <BookingStatusBadge status={b.status} />
        {b.disputeOpen && <Badge variant="danger">{t.admin.disputes.status.OPEN}</Badge>}
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_22rem]">
        <div className="flex min-w-0 flex-col gap-6">
          <Card>
            <CardHeader>
              <CardTitle>{a.details}</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="grid gap-4 sm:grid-cols-2">
                <Item label={a.customer}>
                  {raw.customer.name}
                  {raw.customer.status === "SUSPENDED" && (
                    <Badge variant="danger" className="ms-2">
                      {t.admin.users.statuses.SUSPENDED}
                    </Badge>
                  )}
                  <span className="text-muted-foreground block text-sm" dir="ltr">
                    {[raw.customer.phone, raw.customer.email].filter(Boolean).join(" · ")}
                  </span>
                </Item>
                <Item label={a.hall}>
                  <Link href={`/admin/halls/${b.hall.id}`} className="text-primary hover:underline">
                    {b.hall.name}
                  </Link>
                </Item>
                <Item label={c.when}>
                  <BookingWhen date={b.date} period={b.period} digits={digits} />
                </Item>
                <Item label={a.guests}>{formatNumber(raw.guests, digits)}</Item>
                <Item label={a.created}>{time(raw.createdAt)}</Item>
                {raw.rejectionReason && (
                  <Item label={t.booking.rejectionReason}>{raw.rejectionReason}</Item>
                )}
                {raw.cancelledBy && (
                  <Item label={t.booking.cancelledAt}>
                    {t.booking.cancelledBy[raw.cancelledBy]}
                    {raw.cancelledAt && (
                      <span className="text-muted-foreground block text-sm">
                        {time(raw.cancelledAt)}
                      </span>
                    )}
                  </Item>
                )}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{a.transactions}</CardTitle>
            </CardHeader>
            <CardContent>
              {txns.length === 0 ? (
                <p className="text-muted-foreground">{c.none}</p>
              ) : (
                <ul className="divide-border divide-y">
                  {txns.map((x) => (
                    <li
                      key={x.id}
                      className="flex flex-wrap items-center justify-between gap-3 py-3"
                    >
                      <span>
                        {t.booking.txType[x.type]} · {t.admin.method[x.method]}
                        <span className="text-muted-foreground block text-xs">
                          {time(x.createdAt)}
                          {x.gatewayRef && (
                            <span className="ms-2 font-mono" dir="ltr">
                              {x.gatewayRef}
                            </span>
                          )}
                        </span>
                      </span>
                      <span className="flex items-center gap-3">
                        {x.receiptUrl && (
                          <a
                            href={`/api/receipts/${x.id}`}
                            target="_blank"
                            rel="noopener"
                            className="text-primary text-sm hover:underline"
                          >
                            {a.viewReceipt}
                          </a>
                        )}
                        <span className="font-semibold">{money(x.amount)}</span>
                        <Badge
                          variant={
                            x.status === "SUCCEEDED"
                              ? "success"
                              : x.status === "FAILED"
                                ? "danger"
                                : "pending"
                          }
                        >
                          {t.booking.txStatus[x.status]}
                        </Badge>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{a.disputes}</CardTitle>
            </CardHeader>
            <CardContent>
              {disputes.length === 0 ? (
                <p className="text-muted-foreground">{a.noDisputes}</p>
              ) : (
                <ul className="divide-border divide-y">
                  {disputes.map((d) => (
                    <li key={d.id} className="flex flex-col gap-1 py-3">
                      <span className="flex items-center gap-2">
                        <Badge variant={d.status === "OPEN" ? "danger" : "neutral"}>
                          {t.admin.disputes.status[d.status]}
                        </Badge>
                        <Link
                          href={`/admin/disputes/${d.id}`}
                          className="text-primary text-sm hover:underline"
                        >
                          {c.open}
                        </Link>
                      </span>
                      <span>{d.reason}</span>
                      <span className="text-muted-foreground text-xs">
                        {d.openedBy.name} · {time(d.createdAt)}
                      </span>
                      {d.resolution && <span className="text-sm">{d.resolution}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{a.history}</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="flex flex-col gap-3">
                {audit.map((e) => (
                  <li key={e.id} className="text-sm">
                    <span className="font-medium">{auditActionLabel(e.action)}</span>
                    <span className="text-muted-foreground">
                      {" "}
                      · {e.actor?.name ?? t.admin.audit.system} · {time(e.createdAt)}
                    </span>
                    {e.after !== null && (
                      <code className="text-muted-foreground block truncate text-xs" dir="ltr">
                        {auditJson(e.after)}
                      </code>
                    )}
                  </li>
                ))}
              </ol>
            </CardContent>
          </Card>
        </div>

        <aside className="flex flex-col gap-6 lg:sticky lg:top-24 lg:self-start">
          <Card>
            <CardHeader>
              <CardTitle>{a.money}</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="flex flex-col gap-2 text-sm">
                <Row label={t.booking.total} value={money(raw.total)} strong />
                <Row
                  label={fmt(t.booking.deposit, {
                    percent: formatNumber(raw.depositPercent, digits),
                  })}
                  value={money(raw.depositAmount)}
                />
                <div className="border-border my-1 border-t" />
                <Row label={a.deposit} value={money(f.depositPaid)} />
                <Row label={a.refunded} value={money(f.refunded)} />
                {f.refundPending > 0 && (
                  <Row label={a.refundPending} value={money(f.refundPending)} />
                )}
                <Row label={a.retained} value={money(f.retained)} />
                <Row
                  label={`${a.commission} (${formatNumber(raw.commissionPercent, digits)}٪)`}
                  value={money(f.commission)}
                />
                <Row label={a.hallShare} value={money(f.hallShare)} />
                <Row label={a.paidOut} value={money(f.payoutReceived)} />
                <Row label={a.heldNow} value={money(f.heldByPlatform)} strong />
                {f.overpaid > 0 && <Row label={a.overpaid} value={money(f.overpaid)} />}
              </dl>
              <p className="mt-4 flex items-center gap-2 text-sm">
                <span className="text-muted-foreground">{a.settlement}:</span>
                <Badge variant={b.settlement.releasable ? "pending" : "neutral"}>
                  {
                    t.admin.settlementState[
                      b.settlement.releasable
                        ? "releasable"
                        : f.payoutReceived > 0 && b.settlement.reason === "nothingToRelease"
                          ? "released"
                          : b.settlement.reason
                    ]
                  }
                </Badge>
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>{a.actions}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {!canCancel && extraMax <= 0 && !b.settlement.releasable && (
                <p className="text-muted-foreground text-sm">{a.noActions}</p>
              )}
              {b.settlement.releasable && (
                <AdminActionDialog
                  action="releasePayout"
                  base={{ bookingId: b.id }}
                  trigger={a.release}
                  triggerVariant="primary"
                  title={fmt(a.releaseTitle, { code: b.code })}
                  description={fmt(a.releaseHint, {
                    payout: money(b.settlement.payout),
                    commission: money(b.settlement.commission),
                    account: b.hall.hasPayoutAccount
                      ? `${b.hall.payoutAccountName} (${b.hall.ibanMasked})`
                      : a.noAccount,
                  })}
                  fields={[{ name: "reference", label: c.reference }]}
                  confirm={a.releaseConfirm}
                />
              )}
              {extraMax > 0 && (
                <AdminActionDialog
                  action="issueRefund"
                  base={{ bookingId: b.id }}
                  trigger={a.refund}
                  title={fmt(a.refundTitle, { code: b.code })}
                  description={fmt(a.refundHint, { max: money(extraMax) })}
                  fields={[
                    { name: "amount", label: a.refundAmount, kind: "money", required: true },
                    { name: "reason", label: c.reason, kind: "textarea", required: true },
                  ]}
                  confirm={a.refundConfirm}
                />
              )}
              {canCancel && quote?.allowed && (
                <AdminActionDialog
                  action="adminCancel"
                  base={{ bookingId: b.id }}
                  trigger={a.cancel}
                  triggerVariant="danger"
                  title={fmt(a.cancelTitle, { code: b.code })}
                  description={
                    b.status === "AWAITING_PAYMENT"
                      ? a.cancelUnpaid
                      : fmt(a.cancelHint, {
                          amount: money(quote.refundAmount),
                          percent: formatNumber(quote.refundPercent, digits),
                        })
                  }
                  fields={[{ name: "reason", label: c.reason, kind: "textarea", required: true }]}
                  confirm={a.cancelConfirm}
                  confirmVariant="danger"
                />
              )}
            </CardContent>
          </Card>
        </aside>
      </div>
      <BookingChat actor={user} bookingId={raw.id} settings={settings} />
    </div>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground text-sm">{label}</dt>
      <dd className="font-medium">{children}</dd>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-3">
      <dt className={strong ? "font-semibold" : "text-muted-foreground"}>{label}</dt>
      <dd className={strong ? "font-semibold" : undefined}>{value}</dd>
    </div>
  );
}
