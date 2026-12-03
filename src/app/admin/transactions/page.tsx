import type { Metadata } from "next";
import Link from "next/link";
import { Banknote } from "lucide-react";
import { TabLinks } from "@/components/admin/tab-links";
import { t } from "@/lib/i18n";
import { prisma } from "@/lib/prisma";
import { formatMoney } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { StatCard } from "@/components/layout/stat-card";
import { Badge } from "@/components/ui/badge";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata: Metadata = { title: t.admin.transactions.title };
export const dynamic = "force-dynamic";

const TX_TYPES = ["DEPOSIT", "REFUND", "COMMISSION", "PAYOUT"] as const;

/** A-03: the ledger: every deposit, refund, commission and payout, newest first. */
export default async function AdminTransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string }>;
}) {
  await requireRole(["ADMIN"]);
  const settings = await getSettings();
  const asked = (await searchParams).type;
  const type = (TX_TYPES as readonly string[]).includes(asked ?? "")
    ? (asked as (typeof TX_TYPES)[number])
    : undefined;
  const [rows, deposits, refunds, released] = await Promise.all([
    prisma.transaction.findMany({
      where: type ? { type } : undefined,
      orderBy: { createdAt: "desc" },
      take: 300,
      include: {
        booking: { select: { code: true, status: true } },
        hall: { select: { name: true } },
      },
    }),
    prisma.transaction.aggregate({
      where: { type: "DEPOSIT", status: "SUCCEEDED" },
      _sum: { amount: true },
    }),
    prisma.transaction.aggregate({
      where: { type: "REFUND", status: { in: ["SUCCEEDED", "PENDING"] } },
      _sum: { amount: true },
    }),
    prisma.transaction.aggregate({
      where: { type: { in: ["PAYOUT", "COMMISSION"] }, status: "SUCCEEDED" },
      _sum: { amount: true },
    }),
  ]);
  const money = (m: number) => formatMoney(m, settings.currency, settings.digits);
  // Deposits received minus refunds and money already released (commission and payouts).
  const held =
    (deposits._sum.amount ?? 0) - (refunds._sum.amount ?? 0) - (released._sum.amount ?? 0);
  const time = (d: Date) =>
    new Intl.DateTimeFormat(`ar-u-nu-${settings.digits}`, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: settings.timezone,
    }).format(d);

  return (
    <>
      <PageHeader title={t.admin.transactions.title} subtitle={t.admin.transactions.subtitle} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <StatCard label={t.adminMoney.held} value={money(held)} />
        <StatCard label={t.adminMoney.refunded} value={money(refunds._sum.amount ?? 0)} />
      </div>
      <TabLinks
        label={t.admin.transactions.type}
        items={[
          {
            href: "/admin/transactions",
            label: t.admin.transactions.allTypes,
            active: !type,
          },
          ...TX_TYPES.map((x) => ({
            href: `/admin/transactions?type=${x}`,
            label: t.booking.txType[x],
            active: x === type,
          })),
        ]}
      />
      {rows.length === 0 ? (
        <EmptyState icon={<Banknote />} title={t.adminMoney.empty} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.adminMoney.date}</TableHead>
              <TableHead>{t.adminMoney.type}</TableHead>
              <TableHead>{t.admin.bookings.method}</TableHead>
              <TableHead>{t.adminMoney.booking}</TableHead>
              <TableHead>{t.adminMoney.hall}</TableHead>
              <TableHead>{t.adminMoney.amount}</TableHead>
              <TableHead>{t.adminMoney.status}</TableHead>
              <TableHead>{t.adminMoney.ref}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="text-sm">{time(r.createdAt)}</TableCell>
                <TableCell>{t.booking.txType[r.type]}</TableCell>
                <TableCell className="text-sm">
                  {t.admin.method[r.method]}
                  {r.receiptUrl && (
                    <a
                      href={`/api/receipts/${r.id}`}
                      target="_blank"
                      rel="noopener"
                      className="text-primary block text-xs hover:underline"
                    >
                      {t.admin.bookings.viewReceipt}
                    </a>
                  )}
                </TableCell>
                <TableCell>
                  {r.booking && (
                    <span className="flex flex-col items-start gap-1">
                      <Link
                        href={`/admin/bookings/${r.booking.code}`}
                        className="text-primary font-mono text-sm hover:underline"
                        dir="ltr"
                      >
                        {r.booking.code}
                      </Link>
                      <BookingStatusBadge status={r.booking.status} />
                    </span>
                  )}
                </TableCell>
                <TableCell>{r.hall?.name}</TableCell>
                <TableCell className="font-semibold">
                  {formatMoney(r.amount, r.currency, settings.digits)}
                </TableCell>
                <TableCell>
                  <Badge
                    variant={
                      r.status === "SUCCEEDED"
                        ? "success"
                        : r.status === "FAILED"
                          ? "danger"
                          : "pending"
                    }
                  >
                    {t.booking.txStatus[r.status]}
                  </Badge>
                </TableCell>
                <TableCell className="font-mono text-xs" dir="ltr">
                  {r.gatewayRef}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </>
  );
}
