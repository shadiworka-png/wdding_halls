import type { Metadata } from "next";
import { Banknote } from "lucide-react";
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

export const metadata: Metadata = { title: t.adminMoney.title };
export const dynamic = "force-dynamic";

/** A-03 (first cut; payouts and the full finance view come in Phase 6). */
export default async function AdminTransactionsPage() {
  await requireRole(["ADMIN"]);
  const settings = await getSettings();
  const [rows, deposits, refunds] = await Promise.all([
    prisma.transaction.findMany({
      orderBy: { createdAt: "desc" },
      take: 200,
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
      where: { type: "REFUND", status: "SUCCEEDED" },
      _sum: { amount: true },
    }),
  ]);
  const money = (m: number) => formatMoney(m, settings.currency, settings.digits);
  const held = (deposits._sum.amount ?? 0) - (refunds._sum.amount ?? 0);
  const time = (d: Date) =>
    new Intl.DateTimeFormat(`ar-u-nu-${settings.digits}`, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: settings.timezone,
    }).format(d);

  return (
    <>
      <PageHeader title={t.adminMoney.title} subtitle={t.adminMoney.subtitle} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <StatCard label={t.adminMoney.held} value={money(held)} />
        <StatCard label={t.adminMoney.refunded} value={money(refunds._sum.amount ?? 0)} />
      </div>
      {rows.length === 0 ? (
        <EmptyState icon={<Banknote />} title={t.adminMoney.empty} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.adminMoney.date}</TableHead>
              <TableHead>{t.adminMoney.type}</TableHead>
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
                <TableCell>
                  {r.booking && (
                    <span className="flex flex-col items-start gap-1">
                      <span className="font-mono text-sm" dir="ltr">
                        {r.booking.code}
                      </span>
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
