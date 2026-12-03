import type { Metadata } from "next";
import Link from "next/link";
import { CalendarHeart } from "lucide-react";
import { t } from "@/lib/i18n";
import { formatDay, formatMoney } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { getCustomerBookings } from "@/server/bookings/queries";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const metadata: Metadata = { title: t.dashboards.accountTitle };
export const dynamic = "force-dynamic";

export default async function AccountPage() {
  const user = await requireRole(["CUSTOMER"]);
  const [settings, bookings] = await Promise.all([getSettings(), getCustomerBookings(user.id)]);
  const browse = (
    <Button asChild>
      <Link href="/halls">{t.dashboards.browseHalls}</Link>
    </Button>
  );
  return (
    <>
      <PageHeader
        title={`${t.dashboards.accountTitle}: ${user.name}`}
        subtitle={t.dashboards.accountSubtitle}
        action={bookings.length > 0 ? browse : undefined}
      />
      {bookings.length === 0 ? (
        <EmptyState
          icon={<CalendarHeart />}
          title={t.dashboards.accountEmpty}
          description={t.dashboards.accountEmptyHint}
          action={browse}
        />
      ) : (
        <section aria-labelledby="my-bookings" className="flex flex-col gap-4">
          <h2 id="my-bookings" className="text-xl font-semibold">
            {t.booking.myBookings}
          </h2>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t.booking.code}</TableHead>
                <TableHead>{t.booking.hall}</TableHead>
                <TableHead>{t.booking.when}</TableHead>
                <TableHead>{t.booking.total}</TableHead>
                <TableHead>{t.booking.status_}</TableHead>
                <TableHead>
                  <span className="sr-only">{t.booking.view}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {bookings.map((b) => (
                <TableRow key={b.id}>
                  <TableCell className="font-mono text-sm" dir="ltr">
                    {b.code}
                  </TableCell>
                  <TableCell className="font-medium">{b.hall.name}</TableCell>
                  <TableCell>
                    {formatDay(b.date, { dateStyle: "medium" }, settings.digits)}
                    <span className="text-muted-foreground block text-xs">
                      {t.period[b.period]}
                    </span>
                  </TableCell>
                  <TableCell>{formatMoney(b.total, b.currency, settings.digits)}</TableCell>
                  <TableCell>
                    <BookingStatusBadge status={b.status} />
                  </TableCell>
                  <TableCell>
                    <Link
                      href={`/account/bookings/${b.code}`}
                      className="text-primary font-medium underline-offset-4 hover:underline"
                    >
                      {t.booking.view}
                      <span className="sr-only"> {b.code}</span>
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </section>
      )}
    </>
  );
}
