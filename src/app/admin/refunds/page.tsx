import type { Metadata } from "next";
import Link from "next/link";
import { Undo2 } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatMoney } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { listRefunds } from "@/server/admin/finance";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Badge } from "@/components/ui/badge";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { formatDateTime } from "@/components/hall-dashboard/booking-when";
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

export const metadata: Metadata = { title: t.admin.refunds.title };
export const dynamic = "force-dynamic";

/** A-05: refunds that go back by bank transfer, and every refund already sent. */
export default async function AdminRefundsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireRole(["ADMIN"]);
  const settings = await getSettings();
  const sp = await searchParams;
  const status = sp.status === "SUCCEEDED" ? "SUCCEEDED" : "PENDING";
  const rows = await listRefunds(status);
  const { digits } = settings;
  const r = t.admin.refunds;
  const c = t.admin.common;

  return (
    <>
      <PageHeader title={r.title} subtitle={r.subtitle} />
      <TabLinks
        label={c.filter}
        items={(["PENDING", "SUCCEEDED"] as const).map((s) => ({
          href: `/admin/refunds?status=${s}`,
          label: r.tabs[s],
          active: s === status,
        }))}
      />
      {rows.length === 0 ? (
        <EmptyState icon={<Undo2 />} title={r.empty} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{c.booking}</TableHead>
              <TableHead>{r.contact}</TableHead>
              <TableHead>{c.amount}</TableHead>
              <TableHead>{t.admin.bookings.method}</TableHead>
              <TableHead>{r.created}</TableHead>
              <TableHead>{c.status}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((x) => {
              const amount = formatMoney(x.amount, x.currency, digits);
              const b = x.booking!;
              return (
                <TableRow key={x.id} data-testid={`refund-${b.code}`}>
                  <TableCell>
                    <div className="flex flex-col items-start gap-1">
                      <Link
                        href={`/admin/bookings/${b.code}`}
                        className="text-primary font-mono text-sm font-semibold hover:underline"
                        dir="ltr"
                      >
                        {b.code}
                      </Link>
                      <span className="text-xs">{b.hall.name}</span>
                      <BookingStatusBadge status={b.status} />
                    </div>
                  </TableCell>
                  <TableCell className="text-sm">
                    {b.customer.name}
                    <span className="text-muted-foreground block text-xs" dir="ltr">
                      {b.customer.phone ?? b.customer.email}
                    </span>
                  </TableCell>
                  <TableCell className="font-semibold">{amount}</TableCell>
                  <TableCell>{t.admin.method[x.method]}</TableCell>
                  <TableCell className="text-sm">
                    {formatDateTime(x.createdAt, digits, settings.timezone)}
                  </TableCell>
                  <TableCell>
                    {x.status === "PENDING" ? (
                      <div className="flex flex-col items-start gap-2">
                        <Badge variant="pending">{t.booking.txStatus.PENDING}</Badge>
                        <AdminActionDialog
                          action="completeRefund"
                          base={{ transactionId: x.id }}
                          trigger={r.markSent}
                          triggerVariant="primary"
                          triggerSrLabel={b.code}
                          title={fmt(r.markSentTitle, { code: b.code })}
                          description={fmt(r.markSentHint, { amount })}
                          fields={[{ name: "reference", label: c.reference }]}
                          confirm={r.markSent}
                        />
                      </div>
                    ) : (
                      <Badge variant="success">{t.booking.txStatus.SUCCEEDED}</Badge>
                    )}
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
