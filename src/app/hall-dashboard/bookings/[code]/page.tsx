import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatDay, formatMoney, formatNumber } from "@/lib/format";
import { can } from "@/lib/hall-dashboard/permissions";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { runBookingTimeouts } from "@/server/bookings/service";
import { cancelDialogText } from "@/server/bookings/view";
import { getHallBookingDetail } from "@/server/hall-dashboard/bookings";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { HallBookingActions } from "@/components/bookings/hall-booking-actions";
import { CancelBookingDialog } from "@/components/bookings/cancel-booking-dialog";
import { BookingWhen, formatDateTime } from "@/components/hall-dashboard/booking-when";
import { Deadline } from "@/components/hall-dashboard/deadline";
import { BalanceBadge, PayoutBadge } from "@/components/hall-dashboard/finance-badges";
import { OpenDisputeDialog } from "@/components/bookings/open-dispute-dialog";
import { DisputeNotice } from "@/components/bookings/dispute-notice";
import { disputeStateFor } from "@/server/admin/disputes";
import { RecordBalanceDialog } from "@/components/hall-dashboard/record-balance-dialog";
import { pendingRescheduleFor } from "@/server/bookings/reschedule";
import { BookingChat } from "@/components/engagement/booking-chat";
import { RescheduleDecision } from "@/components/engagement/reschedule";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: fmt(t.hallDashboard.detail.title, { code: (await params).code }) };
}

/** One booking on the user's hall: details for everyone, decisions and money for the manager. */
export default async function HallBookingDetailPage({ params }: Props) {
  const user = await requireRole(["HALL_MANAGER", "HALL_STAFF"]);
  const [{ code }, settings] = await Promise.all([params, getSettings()]);
  const first = await getHallBookingDetail(user, code, settings);
  if (!first) notFound();
  await runBookingTimeouts(settings, new Date(), { bookingId: first.booking.id });
  const detail = (await getHallBookingDetail(user, code, settings))!;
  const { booking: b, access, finance } = detail;
  const { digits } = settings;
  const money = (m: number) => formatMoney(m, b.currency, digits);
  const d = t.hallDashboard.detail;
  // Disputes are a manager matter (staff see bookings only).
  const dispute =
    user.role === "HALL_MANAGER" && can(access, "viewFinances")
      ? await disputeStateFor(b.id, b.status)
      : null;
  const pendingMove = b.status === "CONFIRMED" ? await pendingRescheduleFor(b.id) : null;
  const slot = (date: Date, p: keyof typeof t.period) =>
    `${formatDay(date, { dateStyle: "long" }, digits)} (${t.period[p]})`;
  const cancelText =
    can(access, "cancelBookings") && b.status === "CONFIRMED"
      ? cancelDialogText(user, b, settings)
      : null;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/hall-dashboard/bookings"
        className="text-primary inline-flex w-fit items-center gap-1 text-sm font-medium underline-offset-4 hover:underline"
      >
        <ChevronRight className="size-4" aria-hidden />
        {d.back}
      </Link>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-bold">
            {fmt(d.title, { code: "" })}
            <span dir="ltr" className="font-mono">
              {b.code}
            </span>
          </h1>
          <BookingStatusBadge status={b.status} />
        </div>
        {b.status === "AWAITING_HALL_CONFIRMATION" && b.confirmDeadline && (
          <Deadline at={b.confirmDeadline} digits={digits} />
        )}
      </div>

      {!can(access, "viewFinances") && (
        <p className="text-muted-foreground text-sm">{d.staffView}</p>
      )}

      {dispute && <DisputeNotice latest={dispute.latest} />}

      {(can(access, "decideBookings") && b.status === "AWAITING_HALL_CONFIRMATION") ||
      cancelText ||
      dispute?.canOpen ? (
        <div className="flex flex-wrap gap-2">
          {can(access, "decideBookings") && b.status === "AWAITING_HALL_CONFIRMATION" && (
            <HallBookingActions bookingId={b.id} code={b.code} />
          )}
          {cancelText && (
            <CancelBookingDialog
              bookingId={b.id}
              title={fmt(t.booking.cancelTitle, { code: b.code })}
              refundText={cancelText}
              hint={t.booking.hallCancelHint}
              triggerLabel={t.booking.hallCancel}
              size="sm"
            />
          )}
          {dispute?.canOpen && <OpenDisputeDialog bookingId={b.id} code={b.code} />}
        </div>
      ) : null}

      {pendingMove && (
        <Card className="border-status-pending" data-testid="reschedule-request">
          <CardHeader>
            <CardTitle>{t.reschedule.hallTitle}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p>
              {fmt(t.reschedule.hallBody, {
                from: slot(pendingMove.fromDate, pendingMove.fromPeriod),
                to: slot(pendingMove.toDate, pendingMove.toPeriod),
                deadline: formatDateTime(pendingMove.deadline, digits, settings.timezone),
              })}
            </p>
            {pendingMove.note && (
              <p className="text-sm">
                <span className="font-semibold">{t.reschedule.customerNote}: </span>
                {pendingMove.note}
              </p>
            )}
            {can(access, "decideBookings") && <RescheduleDecision requestId={pendingMove.id} />}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{d.event}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-muted-foreground">{t.booking.hall}</dt>
                <dd className="font-medium">{b.hall.name}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t.booking.when}</dt>
                <dd>
                  <BookingWhen date={b.date} period={b.period} digits={digits} />
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{t.booking.guests}</dt>
                <dd>{formatNumber(b.guests, digits)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{d.requestedAt}</dt>
                <dd>{formatDateTime(b.createdAt, digits, settings.timezone)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{d.customer}</dt>
                <dd>{detail.customerName}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{d.phone}</dt>
                <dd dir={detail.customerPhone ? "ltr" : undefined} className="text-start">
                  {detail.customerPhone ?? t.booking.phoneHidden}
                </dd>
              </div>
              {b.rejectionReason && (
                <div className="sm:col-span-2">
                  <dt className="text-muted-foreground">{d.rejectionReason}</dt>
                  <dd>{b.rejectionReason}</dd>
                </div>
              )}
              {b.cancelledBy && (
                <div className="sm:col-span-2">
                  <dt className="text-muted-foreground">{t.booking.cancelledAt}</dt>
                  <dd>
                    {t.booking.cancelledBy[b.cancelledBy]}
                    {b.cancelledAt &&
                      ` · ${formatDateTime(b.cancelledAt, digits, settings.timezone)}`}
                  </dd>
                </div>
              )}
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{d.priceLines}</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between gap-4">
                <dt>{t.booking.hallPrice}</dt>
                <dd>{money(b.hallPrice)}</dd>
              </div>
              {b.package && (
                <div className="flex justify-between gap-4">
                  <dt>
                    {t.booking.packagePrice}: {b.package.name}
                    {b.package.includedItems.length > 0 && (
                      <span className="text-muted-foreground block text-xs">
                        {d.included}: {b.package.includedItems.join("، ")}
                      </span>
                    )}
                  </dt>
                  <dd>{money(b.packagePrice)}</dd>
                </div>
              )}
              {b.services.map((s) => (
                <div key={s.id} className="flex justify-between gap-4">
                  <dt>
                    {fmt(t.booking.serviceLine, {
                      name: s.service.name,
                      qty: formatNumber(s.quantity, digits),
                    })}
                  </dt>
                  <dd>{money(s.lineTotal)}</dd>
                </div>
              ))}
              <div className="border-border flex justify-between gap-4 border-t pt-2 font-semibold">
                <dt>{t.booking.total}</dt>
                <dd>{money(b.total)}</dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      </div>

      {finance && (
        <Card>
          <CardHeader>
            <CardTitle>{d.money}</CardTitle>
            <p className="text-muted-foreground text-sm">
              {t.hallDashboard.finances.timing[settings.payoutTiming]}
            </p>
          </CardHeader>
          <CardContent className="flex flex-col gap-6">
            <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
              <div>
                <dt className="text-muted-foreground">{d.depositPaid}</dt>
                <dd className="font-medium">{money(finance.depositPaid)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{d.refunded}</dt>
                <dd className="font-medium">{money(finance.refunded)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">
                  {fmt(d.commission, { percent: formatNumber(b.commissionPercent, digits) })}
                </dt>
                <dd className="font-medium">{money(finance.commission)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{d.hallShare}</dt>
                <dd className="font-medium">{money(finance.hallShare)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{d.payout}</dt>
                <dd className="flex flex-wrap items-center gap-2">
                  <PayoutBadge state={finance.payoutState} />
                  {finance.payoutReceived > 0 && (
                    <span>
                      {d.payoutReceived}: {money(finance.payoutReceived)}
                    </span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">{d.balance}</dt>
                <dd className="flex flex-wrap items-center gap-2">
                  <span className="font-medium">{money(b.balanceAmount)}</span>
                  <BalanceBadge state={finance.balanceState} />
                  {b.balancePaidAt && (
                    <span className="text-muted-foreground text-xs">
                      {fmt(d.balancePaidOn, {
                        date: formatDateTime(b.balancePaidAt, digits, settings.timezone),
                      })}
                    </span>
                  )}
                </dd>
              </div>
            </dl>
            {detail.canRecordBalance && (
              <div>
                <RecordBalanceDialog
                  bookingId={b.id}
                  code={b.code}
                  amount={money(b.balanceAmount)}
                  size="md"
                />
              </div>
            )}
            <section aria-labelledby="tx-title" className="flex flex-col gap-3">
              <h3 id="tx-title" className="font-semibold">
                {d.transactions}
              </h3>
              {detail.transactions.length === 0 ? (
                <p className="text-muted-foreground text-sm">{d.noTransactions}</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{d.txDate}</TableHead>
                      <TableHead>{d.txType}</TableHead>
                      <TableHead>{d.txAmount}</TableHead>
                      <TableHead>{d.txStatus}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {detail.transactions.map((x) => (
                      <TableRow key={x.id}>
                        <TableCell>
                          {formatDateTime(x.createdAt, digits, settings.timezone)}
                        </TableCell>
                        <TableCell>{t.booking.txType[x.type]}</TableCell>
                        <TableCell>{money(x.amount)}</TableCell>
                        <TableCell>{t.booking.txStatus[x.status]}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </section>
          </CardContent>
        </Card>
      )}

      <BookingChat actor={user} bookingId={b.id} settings={settings} />
    </div>
  );
}
