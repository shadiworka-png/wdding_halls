import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import type { BookingStatus } from "@prisma/client";
import { fmt, t } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/format";
import { BOOKING_STATUSES } from "@/lib/bookings/state-machine";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { listAdminBookings } from "@/server/admin/bookings";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Badge } from "@/components/ui/badge";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { BookingWhen } from "@/components/hall-dashboard/booking-when";
import { Pager, query } from "@/components/admin/pager";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata: Metadata = { title: t.admin.bookings.title };
export const dynamic = "force-dynamic";

export default async function AdminBookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string; page?: string }>;
}) {
  const user = await requireRole(["ADMIN"]);
  const settings = await getSettings();
  const sp = await searchParams;
  const status = (BOOKING_STATUSES as readonly string[]).includes(sp.status ?? "")
    ? (sp.status as BookingStatus)
    : undefined;
  const q = (sp.q ?? "").slice(0, 100);
  const { rows, total, page, pages } = await listAdminBookings(user, {
    q,
    status,
    page: Number(sp.page) || 1,
  });
  const { digits } = settings;
  const b = t.admin.bookings;
  const c = t.admin.common;

  return (
    <>
      <PageHeader title={b.title} subtitle={b.subtitle} />
      <form method="get" className="mb-6 flex flex-wrap items-end gap-3">
        <Field id="bk-q" label={b.searchLabel} className="min-w-64 flex-1">
          <Input name="q" defaultValue={q} />
        </Field>
        <Field id="bk-status" label={b.statusLabel} className="min-w-48">
          <NativeSelect name="status" defaultValue={status ?? ""}>
            <option value="">{b.all}</option>
            {BOOKING_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t.booking.status[s]}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Button type="submit" variant="outline">
          {c.search}
        </Button>
      </form>
      <p className="text-muted-foreground mb-3 text-sm">
        {fmt(c.count, { n: formatNumber(total, digits) })}
      </p>
      {rows.length === 0 ? (
        <EmptyState icon={<CalendarCheck />} title={b.empty} />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{c.booking}</TableHead>
              <TableHead>{c.customer}</TableHead>
              <TableHead>{c.hall}</TableHead>
              <TableHead>{c.when}</TableHead>
              <TableHead>{b.total}</TableHead>
              <TableHead>{c.status}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  <Link
                    href={`/admin/bookings/${r.code}`}
                    className="text-primary font-mono text-sm font-semibold hover:underline"
                    dir="ltr"
                  >
                    {r.code}
                  </Link>
                </TableCell>
                <TableCell>{r.customer.name}</TableCell>
                <TableCell>{r.hall.name}</TableCell>
                <TableCell className="min-w-40">
                  <BookingWhen date={r.date} period={r.period} digits={digits} />
                </TableCell>
                <TableCell>{formatMoney(r.total, r.currency, digits)}</TableCell>
                <TableCell>
                  <div className="flex flex-col items-start gap-1">
                    <BookingStatusBadge status={r.status} />
                    {r._count.disputes > 0 && (
                      <Badge variant="danger">{t.admin.disputes.status.OPEN}</Badge>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      <Pager
        page={page}
        pages={pages}
        digits={digits}
        hrefFor={(p) => `/admin/bookings${query({ q, status, page: p })}`}
      />
    </>
  );
}
