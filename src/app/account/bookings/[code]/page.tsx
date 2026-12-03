import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatDay, formatMoney, formatNumber } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { runBookingTimeouts } from "@/server/bookings/service";
import { findSimilarHalls, getCustomerBooking } from "@/server/bookings/queries";
import { cancelDialogText } from "@/server/bookings/view";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { PayButton } from "@/components/bookings/pay-button";
import { CancelBookingDialog } from "@/components/bookings/cancel-booking-dialog";
import { HallCard } from "@/components/halls/hall-card";
import { FormError } from "@/components/auth/form-error";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { BankTransferCard } from "@/components/bookings/bank-transfer-card";
import { OpenDisputeDialog } from "@/components/bookings/open-dispute-dialog";
import { DisputeNotice } from "@/components/bookings/dispute-notice";
import { disputeStateFor } from "@/server/admin/disputes";
import { formatIban } from "@/lib/admin/iban";
import { addDays, toIsoDate, todayIn } from "@/lib/dates";
import { searchHorizon } from "@/lib/halls/search-params";
import { reviewEligibility } from "@/lib/reviews/rules";
import { getBookingReview } from "@/server/reviews/queries";
import { rescheduleStatusFor } from "@/server/bookings/reschedule";
import { BookingChat } from "@/components/engagement/booking-chat";
import { RescheduleDialog, WithdrawRescheduleButton } from "@/components/engagement/reschedule";
import { ReviewForm } from "@/components/reviews/review-form";
import { ReviewCard } from "@/components/reviews/review-card";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ payment?: string }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: fmt(t.booking.detailTitle, { code: (await params).code }) };
}

export default async function BookingDetailPage({ params, searchParams }: Props) {
  const user = await requireRole(["CUSTOMER"]);
  const [{ code }, sp, settings] = await Promise.all([params, searchParams, getSettings()]);
  const found = await getCustomerBooking(user.id, code);
  if (!found) notFound();
  // Apply any timeout that is due before showing the booking.
  const changed = await runBookingTimeouts(settings, new Date(), { bookingId: found.id });
  const booking =
    changed.expired + changed.rejected + changed.completed > 0
      ? (await getCustomerBooking(user.id, code))!
      : found;

  const { digits, currency } = settings;
  const money = (m: number) => formatMoney(m, booking.currency || currency, digits);
  const time = (d: Date) =>
    new Intl.DateTimeFormat(`ar-u-nu-${digits}`, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: settings.timezone,
    }).format(d);
  const pendingReceipt = booking.transactions.find(
    (x) => x.type === "DEPOSIT" && x.method === "BANK_TRANSFER" && x.status === "PENDING",
  );
  const rejectedReceipt = booking.transactions.some(
    (x) => x.type === "DEPOSIT" && x.method === "BANK_TRANSFER" && x.status === "FAILED",
  );
  const cancelText = pendingReceipt ? null : cancelDialogText(user, booking, settings);
  const dispute = await disputeStateFor(booking.id, booking.status);
  const similar =
    booking.status === "REJECTED"
      ? await findSimilarHalls(booking, booking.hall.city, settings)
      : [];

  const today = todayIn(settings.timezone);
  const [review, reschedule] = await Promise.all([
    getBookingReview(booking.id),
    rescheduleStatusFor(booking, settings),
  ]);
  const canReview = reviewEligibility({
    status: booking.status,
    eventDate: toIsoDate(booking.date),
    today,
    hasReview: !!review,
    windowDays: settings.reviewWindowDays,
  });
  const slot = (d: Date, p: keyof typeof t.period) =>
    `${formatDay(d, { dateStyle: "long" }, digits)} (${t.period[p]})`;
  const latestRs = reschedule.latest;
  const rescheduleNote = latestRs
    ? {
        PENDING: fmt(t.reschedule.pending, {
          to: slot(latestRs.toDate, latestRs.toPeriod),
          deadline: time(latestRs.deadline),
        }),
        APPROVED: fmt(t.reschedule.approved, {
          from: slot(latestRs.fromDate, latestRs.fromPeriod),
          to: slot(latestRs.toDate, latestRs.toPeriod),
        }),
        DECLINED: fmt(t.reschedule.declined, {
          to: slot(latestRs.toDate, latestRs.toPeriod),
          reason: latestRs.declineReason ?? "",
        }),
        EXPIRED: fmt(t.reschedule.expired, { to: slot(latestRs.toDate, latestRs.toPeriod) }),
        CANCELLED: null,
      }[latestRs.status]
    : null;
  const showReschedule =
    booking.status === "CONFIRMED" && (reschedule.eligibility.ok || !!rescheduleNote);
  const rescheduleDays = formatNumber(settings.rescheduleMinDaysBefore, digits);

  const notice: Record<typeof booking.status, string> = {
    AWAITING_PAYMENT: booking.expiresAt
      ? fmt(t.booking.payBefore, { time: time(booking.expiresAt) })
      : "",
    AWAITING_HALL_CONFIRMATION: booking.confirmDeadline
      ? fmt(t.booking.awaitingHall, { time: time(booking.confirmDeadline) })
      : "",
    CONFIRMED: fmt(t.booking.confirmedNote, { amount: money(booking.balanceAmount) }),
    COMPLETED: t.booking.completedNote,
    EXPIRED: t.booking.expiredNote,
    REJECTED: booking.rejectionReason ? t.booking.rejectedNote : t.booking.autoRejectedNote,
    CANCELLED: fmt(t.booking.cancelledNote, {
      by: booking.cancelledBy ? t.booking.cancelledBy[booking.cancelledBy] : "",
    }),
  };

  return (
    <div className="flex flex-col gap-8">
      <Link
        href="/account"
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
      >
        <ChevronRight className="size-4" aria-hidden />
        {t.booking.myBookings}
      </Link>

      <header className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-bold">{fmt(t.booking.detailTitle, { code: booking.code })}</h1>
        <BookingStatusBadge status={booking.status} />
      </header>

      {sp.payment === "failed" && booking.status === "AWAITING_PAYMENT" && (
        <FormError message={t.errors.paymentFailed} />
      )}

      <div className="grid gap-8 lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-6">
          <Card className="flex flex-col gap-4 p-6">
            <p className="text-lg" data-testid="booking-notice">
              {notice[booking.status]}
            </p>
            {booking.rejectionReason && (
              <p>
                <span className="font-semibold">{t.booking.rejectionReason}: </span>
                {booking.rejectionReason}
              </p>
            )}
            {pendingReceipt && (
              <div role="status" className="bg-status-pending-soft rounded-md px-4 py-3">
                <p className="font-semibold">{t.bankTransfer.pendingTitle}</p>
                <p className="text-sm">
                  {fmt(t.bankTransfer.pending, { amount: money(pendingReceipt.amount) })}
                </p>
              </div>
            )}
            <DisputeNotice latest={dispute.latest} />
            {booking.refundAmount !== null && booking.refundAmount > 0 && (
              <p>
                <span className="font-semibold">{t.booking.refunded}: </span>
                {money(booking.refundAmount)}
              </p>
            )}
            <div className="flex flex-wrap gap-3">
              {booking.status === "AWAITING_PAYMENT" && !pendingReceipt && (
                <PayButton
                  bookingId={booking.id}
                  label={fmt(t.booking.payDeposit, { amount: money(booking.depositAmount) })}
                />
              )}
              {cancelText && (
                <CancelBookingDialog
                  bookingId={booking.id}
                  title={fmt(t.booking.cancelTitle, { code: booking.code })}
                  refundText={cancelText}
                  hint={
                    booking.status === "CONFIRMED"
                      ? fmt(t.booking.cancelPolicy, {
                          days: formatNumber(
                            Math.max(...settings.cancellationTiers.map((x) => x.minDaysBefore)),
                            digits,
                          ),
                        })
                      : undefined
                  }
                />
              )}
              {dispute.canOpen && <OpenDisputeDialog bookingId={booking.id} code={booking.code} />}
              {booking.transactions.some(
                (x) => x.type === "DEPOSIT" && x.status === "SUCCEEDED",
              ) && (
                <Link
                  href={`/account/bookings/${booking.code}/document`}
                  className="text-primary self-center text-sm underline-offset-4 hover:underline"
                >
                  {t.bookingDoc.link}
                </Link>
              )}
            </div>
          </Card>

          {showReschedule && (
            <Card className="flex flex-col gap-3 p-6" data-testid="reschedule">
              <h2 className="text-xl font-semibold">{t.reschedule.title}</h2>
              {rescheduleNote && <p role="status">{rescheduleNote}</p>}
              {reschedule.pending ? (
                <WithdrawRescheduleButton requestId={reschedule.pending.id} />
              ) : reschedule.eligibility.ok ? (
                <>
                  <p className="text-muted-foreground text-sm">
                    {fmt(t.reschedule.hint, { days: rescheduleDays })}
                  </p>
                  <div>
                    <RescheduleDialog
                      bookingId={booking.id}
                      code={booking.code}
                      hint={fmt(t.reschedule.hint, { days: rescheduleDays })}
                      minDate={addDays(today, 1)}
                      maxDate={searchHorizon(today, settings.calendarMonthsAhead)}
                      calendarHref={`/halls/${booking.hall.slug}#calendar`}
                    />
                  </div>
                </>
              ) : (
                <p className="text-muted-foreground text-sm">
                  {reschedule.eligibility.reason === "rescheduleUsed"
                    ? t.reschedule.used
                    : fmt(t.reschedule.tooLate, { days: rescheduleDays })}
                </p>
              )}
            </Card>
          )}

          {booking.status === "COMPLETED" && (
            <section
              id="review"
              aria-labelledby="review-title"
              className="border-border bg-surface flex scroll-mt-24 flex-col gap-4 rounded-lg border p-6"
            >
              <h2 id="review-title" className="text-xl font-semibold">
                {review ? t.reviews.yourReview : t.reviews.formTitle}
              </h2>
              {review ? (
                <>
                  {!review.isPublic && (
                    <p
                      role="status"
                      className="bg-danger-soft text-danger rounded-md px-3 py-2 text-sm"
                    >
                      {t.reviews.hiddenByAdmin}
                      {review.hiddenReason &&
                        ` · ${t.reviews.hiddenReason}: ${review.hiddenReason}`}
                    </p>
                  )}
                  <ReviewCard review={{ ...review, author: t.chat.you }} digits={digits} />
                </>
              ) : canReview.ok ? (
                <ReviewForm
                  bookingId={booking.id}
                  maxPhotos={settings.reviewMaxPhotos}
                  daysLeftText={fmt(t.reviews.daysLeft, {
                    n: formatNumber(canReview.daysLeft, digits),
                  })}
                />
              ) : (
                <p className="text-muted-foreground">{t.reviews.windowClosed}</p>
              )}
            </section>
          )}

          {booking.status === "AWAITING_PAYMENT" &&
            !pendingReceipt &&
            settings.bankTransfer.enabled && (
              <BankTransferCard
                bookingId={booking.id}
                code={booking.code}
                amount={money(booking.depositAmount)}
                bank={{
                  bankName: settings.bankTransfer.bankName,
                  accountName: settings.bankTransfer.accountName,
                  iban: formatIban(settings.bankTransfer.iban),
                }}
                maxMb={Math.floor(settings.maxDocumentBytes / (1024 * 1024))}
                rejectedBefore={rejectedReceipt}
              />
            )}

          <Card className="p-6">
            <dl className="grid gap-4 sm:grid-cols-2">
              <Item label={t.booking.hall}>
                <Link href={`/halls/${booking.hall.slug}`} className="text-primary hover:underline">
                  {booking.hall.name}
                </Link>
                <span className="text-muted-foreground block text-sm">
                  {booking.hall.city}، {booking.hall.area}
                </span>
              </Item>
              <Item label={t.booking.date}>
                {formatDay(booking.date, { dateStyle: "full" }, digits)}
                <span className="text-muted-foreground block text-sm">
                  {formatDay(booking.date, { dateStyle: "long" }, digits, "islamic-umalqura")}
                </span>
              </Item>
              <Item label={t.booking.period}>{t.period[booking.period]}</Item>
              <Item label={t.booking.guests}>{formatNumber(booking.guests, digits)}</Item>
            </dl>
          </Card>

          {booking.transactions.length > 0 && (
            <section aria-labelledby="payments-title" className="flex flex-col gap-3">
              <h2 id="payments-title" className="text-xl font-semibold">
                {t.booking.payments}
              </h2>
              <ul className="divide-border border-border bg-surface divide-y rounded-lg border">
                {booking.transactions.map((tx) => (
                  <li
                    key={tx.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
                  >
                    <span>
                      {t.booking.txType[tx.type]}
                      {tx.method === "BANK_TRANSFER" && ` · ${t.admin.method.BANK_TRANSFER}`}
                      {tx.receiptUrl && (
                        <a
                          href={`/api/receipts/${tx.id}`}
                          target="_blank"
                          rel="noopener"
                          className="text-primary ms-2 text-xs hover:underline"
                        >
                          {t.admin.bookings.viewReceipt}
                        </a>
                      )}
                      <span className="text-muted-foreground block text-xs">
                        {time(tx.createdAt)}
                      </span>
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="font-semibold">{money(tx.amount)}</span>
                      <Badge
                        variant={
                          tx.status === "SUCCEEDED"
                            ? "success"
                            : tx.status === "FAILED"
                              ? "danger"
                              : "pending"
                        }
                      >
                        {t.booking.txStatus[tx.status]}
                      </Badge>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <BookingChat actor={user} bookingId={booking.id} settings={settings} />
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <Card className="flex flex-col gap-3 p-6">
            <h2 className="text-lg font-semibold">{t.booking.summary}</h2>
            <dl className="flex flex-col gap-2 text-sm">
              <Row label={t.booking.hallPrice} value={money(booking.hallPrice)} />
              {booking.package && (
                <Row
                  label={`${t.booking.packagePrice}: ${booking.package.name}`}
                  value={money(booking.packagePrice)}
                />
              )}
              {booking.services.map((s) => (
                <Row
                  key={s.id}
                  label={fmt(t.booking.serviceLine, {
                    name: s.service.name,
                    qty: formatNumber(s.quantity, digits),
                  })}
                  value={money(s.lineTotal)}
                />
              ))}
              <div className="border-border my-1 border-t" />
              <Row label={t.booking.total} value={money(booking.total)} strong />
              <Row
                label={fmt(t.booking.deposit, {
                  percent: formatNumber(booking.depositPercent, digits),
                })}
                value={money(booking.depositAmount)}
                strong
              />
              <Row label={t.booking.balance} value={money(booking.balanceAmount)} />
            </dl>
          </Card>
        </aside>
      </div>

      {booking.status === "REJECTED" && (
        <section aria-labelledby="similar-title" className="flex flex-col gap-4">
          <h2 id="similar-title" className="text-2xl font-bold">
            {t.booking.similarHalls}
          </h2>
          {similar.length === 0 ? (
            <p className="text-muted-foreground">{t.booking.noSimilarHalls}</p>
          ) : (
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
              {similar.map((h) => (
                <HallCard
                  key={h.id}
                  hall={h}
                  currency={currency}
                  digits={digits}
                  query={`?date=${booking.date.toISOString().slice(0, 10)}#calendar`}
                />
              ))}
            </div>
          )}
        </section>
      )}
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
