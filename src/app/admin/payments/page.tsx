import type { Metadata } from "next";
import Link from "next/link";
import { Receipt } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatMoney } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { listPendingReceipts } from "@/server/admin/payments";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Card } from "@/components/ui/card";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { BookingWhen, formatDateTime } from "@/components/hall-dashboard/booking-when";
import { AdminActionDialog } from "@/components/admin/action-dialog";

export const metadata: Metadata = { title: t.admin.receipts.title };
export const dynamic = "force-dynamic";

/** A-03: bank-transfer receipts waiting for the admin. */
export default async function AdminPaymentsPage() {
  await requireRole(["ADMIN"]);
  const settings = await getSettings();
  const receipts = await listPendingReceipts();
  const { digits } = settings;
  const r = t.admin.receipts;
  const c = t.admin.common;

  return (
    <>
      <PageHeader title={r.title} subtitle={r.subtitle} />
      {receipts.length === 0 ? (
        <EmptyState icon={<Receipt />} title={r.empty} description={r.emptyHint} />
      ) : (
        <ul className="flex flex-col gap-4">
          {receipts.map((x) => {
            const amount = formatMoney(x.amount, x.currency, digits);
            const code = x.booking!.code;
            return (
              <li key={x.id}>
                <Card
                  className="flex flex-wrap items-start justify-between gap-4 p-5"
                  data-testid={`receipt-${code}`}
                >
                  <dl className="grid flex-1 gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <dt className="text-muted-foreground">{c.booking}</dt>
                      <dd className="flex flex-col items-start gap-1">
                        <Link
                          href={`/admin/bookings/${code}`}
                          className="text-primary font-mono font-semibold hover:underline"
                          dir="ltr"
                        >
                          {code}
                        </Link>
                        <BookingStatusBadge status={x.booking!.status} />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">
                        {c.customer} · {c.hall}
                      </dt>
                      <dd>
                        {x.booking!.customer.name}
                        <span className="text-muted-foreground block">{x.booking!.hall.name}</span>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{c.when}</dt>
                      <dd>
                        <BookingWhen
                          date={x.booking!.date}
                          period={x.booking!.period}
                          digits={digits}
                        />
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{c.amount}</dt>
                      <dd className="text-lg font-semibold">{amount}</dd>
                      <dd className="text-muted-foreground text-xs">
                        {r.uploaded}: {formatDateTime(x.createdAt, digits, settings.timezone)}
                      </dd>
                    </div>
                  </dl>
                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={`/api/receipts/${x.id}`}
                      target="_blank"
                      rel="noopener"
                      className="text-primary text-sm font-medium underline-offset-4 hover:underline"
                    >
                      {t.admin.bookings.viewReceipt}
                    </a>
                    <AdminActionDialog
                      action="reviewReceipt"
                      base={{ transactionId: x.id, approve: true }}
                      trigger={r.verify}
                      triggerVariant="primary"
                      triggerSrLabel={code}
                      title={fmt(r.verifyTitle, { code })}
                      description={fmt(r.verifyHint, { amount })}
                      fields={[{ name: "note", label: c.note, kind: "textarea" }]}
                      confirm={r.verify}
                    />
                    <AdminActionDialog
                      action="reviewReceipt"
                      base={{ transactionId: x.id, approve: false }}
                      trigger={r.reject}
                      triggerVariant="outline"
                      triggerSrLabel={code}
                      title={fmt(r.rejectTitle, { code })}
                      description={r.rejectHint}
                      fields={[
                        { name: "note", label: r.rejectNote, kind: "textarea", required: true },
                      ]}
                      confirm={r.reject}
                      confirmVariant="danger"
                    />
                  </div>
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
