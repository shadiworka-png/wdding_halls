import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatDay, formatMoney, formatNumber } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { getCustomerBooking } from "@/server/bookings/queries";
import { formatDateTime } from "@/components/hall-dashboard/booking-when";
import { PrintButton } from "@/components/hall-dashboard/print-button";
import { Logo } from "@/components/layout/logo";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ code: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: `${t.bookingDoc.title} ${(await params).code}` };
}

/**
 * C-13: booking confirmation and payment receipt in one printable page. The
 * browser's print dialog saves it as PDF (same approach as the reports, X-20).
 * Only the booking's own customer can open it.
 */
export default async function BookingDocumentPage({ params }: Props) {
  const user = await requireRole(["CUSTOMER"]);
  const [{ code }, settings] = await Promise.all([params, getSettings()]);
  const b = await getCustomerBooking(user.id, code);
  if (!b) notFound();
  const { digits, timezone } = settings;
  const money = (m: number) => formatMoney(m, b.currency, digits);
  const d = t.bookingDoc;
  const confirmed = b.status === "CONFIRMED" || b.status === "COMPLETED";
  const moneyRows = b.transactions.filter(
    (x) => (x.type === "DEPOSIT" || x.type === "REFUND") && x.status !== "FAILED",
  );

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link
          href={`/account/bookings/${b.code}`}
          className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-sm"
        >
          <ChevronRight className="size-4" aria-hidden />
          {d.back}
        </Link>
        <div className="flex flex-col items-end gap-1">
          <PrintButton label={d.print} />
          <span className="text-muted-foreground text-xs">{d.printHint}</span>
        </div>
      </div>

      <article className="border-border bg-surface flex flex-col gap-8 rounded-lg border p-8 print:border-0 print:p-0">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <Logo />
            <h1 className="text-2xl font-bold">{d.title}</h1>
          </div>
          <dl className="text-sm">
            <div className="flex gap-2">
              <dt className="text-muted-foreground">{d.code}:</dt>
              <dd dir="ltr" className="font-mono font-semibold">
                {b.code}
              </dd>
            </div>
            <div className="flex gap-2">
              <dt className="text-muted-foreground">{d.issued}:</dt>
              <dd>{formatDateTime(new Date(), digits, timezone)}</dd>
            </div>
          </dl>
        </header>

        <section aria-labelledby="doc-confirmation" className="flex flex-col gap-3">
          <h2 id="doc-confirmation" className="text-lg font-semibold">
            {d.confirmation}
          </h2>
          {!confirmed && (
            <p className="bg-status-pending-soft rounded-md px-3 py-2 text-sm font-medium">
              {d.notConfirmedYet}
            </p>
          )}
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <Item label={d.status}>{t.booking.status[b.status]}</Item>
            <Item label={d.customer}>{user.name}</Item>
            <Item label={d.hall}>
              {b.hall.name}
              <span className="text-muted-foreground block">
                {b.hall.city}، {b.hall.area}
              </span>
            </Item>
            <Item label={d.event}>
              {formatDay(b.date, { dateStyle: "full" }, digits)} · {t.period[b.period]}
              <span className="text-muted-foreground block">
                {formatDay(b.date, { dateStyle: "long" }, digits, "islamic-umalqura")}
              </span>
            </Item>
            <Item label={t.booking.guests}>{formatNumber(b.guests, digits)}</Item>
          </dl>
          <dl className="border-border flex flex-col gap-1.5 border-t pt-3 text-sm">
            <Row label={t.booking.hallPrice} value={money(b.hallPrice)} />
            {b.package && (
              <Row
                label={`${t.booking.packagePrice}: ${b.package.name}`}
                value={money(b.packagePrice)}
              />
            )}
            {b.services.map((s) => (
              <Row
                key={s.id}
                label={fmt(t.booking.serviceLine, {
                  name: s.service.name,
                  qty: formatNumber(s.quantity, digits),
                })}
                value={money(s.lineTotal)}
              />
            ))}
            <Row label={t.booking.total} value={money(b.total)} strong />
            <Row
              label={fmt(t.booking.deposit, { percent: formatNumber(b.depositPercent, digits) })}
              value={money(b.depositAmount)}
            />
            <Row label={t.booking.balance} value={money(b.balanceAmount)} />
          </dl>
          <p className="text-muted-foreground text-sm">
            {b.balancePaidAt
              ? fmt(d.balancePaid, { date: formatDateTime(b.balancePaidAt, digits, timezone) })
              : d.balanceNote}
          </p>
        </section>

        <section aria-labelledby="doc-receipt" className="flex flex-col gap-3">
          <h2 id="doc-receipt" className="text-lg font-semibold">
            {d.receipt}
          </h2>
          <p className="text-muted-foreground text-sm">{d.paidTo}</p>
          {moneyRows.length === 0 ? (
            <p className="text-sm">{d.noPayments}</p>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-border border-b">
                  <th className="py-2 text-start font-medium">{t.hallDashboard.detail.txDate}</th>
                  <th className="py-2 text-start font-medium">{t.hallDashboard.detail.txType}</th>
                  <th className="py-2 text-start font-medium">{d.txId}</th>
                  <th className="py-2 text-start font-medium">{t.hallDashboard.detail.txStatus}</th>
                  <th className="py-2 text-end font-medium">{t.hallDashboard.detail.txAmount}</th>
                </tr>
              </thead>
              <tbody>
                {moneyRows.map((x) => (
                  <tr key={x.id} className="border-border border-b">
                    <td className="py-2">{formatDateTime(x.createdAt, digits, timezone)}</td>
                    <td className="py-2">
                      {t.booking.txType[x.type]}
                      {x.method === "BANK_TRANSFER" && ` · ${t.admin.method.BANK_TRANSFER}`}
                    </td>
                    <td className="py-2 font-mono text-xs" dir="ltr">
                      {x.id.slice(-10).toUpperCase()}
                    </td>
                    <td className="py-2">{t.booking.txStatus[x.status]}</td>
                    <td className="py-2 text-end font-semibold">
                      {x.type === "REFUND" ? "−" : ""}
                      {money(x.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <footer className="text-muted-foreground border-border border-t pt-4 text-xs">
          {d.footer}
        </footer>
      </article>
    </div>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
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
