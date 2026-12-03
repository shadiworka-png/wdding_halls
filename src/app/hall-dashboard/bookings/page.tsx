import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import type { BookingStatus } from "@prisma/client";
import { fmt, t } from "@/lib/i18n";
import { formatDay, formatMoney, formatNumber } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { prisma } from "@/lib/prisma";
import { runBookingTimeouts } from "@/server/bookings/service";
import { getHallBookings } from "@/server/bookings/queries";
import { cancelDialogText } from "@/server/bookings/view";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Card } from "@/components/ui/card";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { HallBookingActions } from "@/components/bookings/hall-booking-actions";
import { CancelBookingDialog } from "@/components/bookings/cancel-booking-dialog";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: t.booking.hallBookingsTitle };
export const dynamic = "force-dynamic";

const FILTERS: { key: string; label: string; status?: BookingStatus[] }[] = [
  { key: "action", label: t.booking.needsAction, status: ["AWAITING_HALL_CONFIRMATION"] },
  { key: "all", label: t.booking.filterAll },
];

/**
 * H-07 / H-08 (first cut; the full dashboard comes in Phase 5): bookings on
 * the user's halls. Managers confirm, reject or cancel; staff only view.
 */
export default async function HallBookingsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string }>;
}) {
  const user = await requireRole(["HALL_MANAGER", "HALL_STAFF"]);
  const settings = await getSettings();
  const { filter: filterKey } = await searchParams;
  const filter = FILTERS.find((f) => f.key === filterKey) ?? FILTERS[1]!;

  // Apply due timeouts on the user's halls first.
  const halls = await prisma.hall.findMany({
    where:
      user.role === "HALL_MANAGER"
        ? { managerId: user.id }
        : { staff: { some: { userId: user.id } } },
    select: { id: true },
  });
  for (const h of halls) await runBookingTimeouts(settings, new Date(), { hallId: h.id });
  const bookings = await getHallBookings(user, { status: filter.status });

  const isManager = user.role === "HALL_MANAGER";
  const { digits } = settings;
  const time = (d: Date) =>
    new Intl.DateTimeFormat(`ar-u-nu-${digits}`, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: settings.timezone,
    }).format(d);

  return (
    <>
      <PageHeader title={t.booking.hallBookingsTitle} subtitle={t.booking.hallBookingsSubtitle} />
      <nav aria-label={t.booking.status_} className="mb-6 flex gap-2">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/hall-dashboard/bookings?filter=${f.key}`}
            aria-current={f === filter ? "page" : undefined}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm",
              f === filter
                ? "border-primary bg-primary-soft text-primary font-semibold"
                : "border-border",
            )}
          >
            {f.label}
          </Link>
        ))}
      </nav>
      {bookings.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck />}
          title={t.booking.emptyHall}
          description={t.booking.emptyHallHint}
        />
      ) : (
        <ul className="flex flex-col gap-4">
          {bookings.map((b) => {
            const cancelText =
              isManager && b.status === "CONFIRMED"
                ? cancelDialogText(user, { ...b, customerId: "" }, settings)
                : null;
            return (
              <li key={b.id}>
                <Card className="flex flex-col gap-4 p-5" data-testid={`hall-booking-${b.code}`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-mono text-sm" dir="ltr">
                        {b.code}
                      </span>
                      <span className="font-semibold">{b.hall.name}</span>
                      <BookingStatusBadge status={b.status} />
                    </div>
                    {b.status === "AWAITING_HALL_CONFIRMATION" && b.confirmDeadline && (
                      <span className="text-status-pending text-sm font-medium">
                        {fmt(t.booking.deadline, { time: time(b.confirmDeadline) })}
                      </span>
                    )}
                  </div>
                  <dl className="grid gap-3 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-muted-foreground">{t.booking.when}</dt>
                      <dd>
                        {formatDay(b.date, { dateStyle: "medium" }, digits)} · {t.period[b.period]}
                        <span className="text-muted-foreground block text-xs">
                          {formatDay(b.date, { dateStyle: "medium" }, digits, "islamic-umalqura")}
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{t.booking.customer}</dt>
                      <dd>
                        {b.customerName}
                        <span
                          className="text-muted-foreground block text-xs"
                          dir={b.customerPhone ? "ltr" : undefined}
                        >
                          {b.customerPhone ?? t.booking.phoneHidden}
                        </span>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{t.booking.guests}</dt>
                      <dd>
                        {formatNumber(b.guests, digits)}
                        {b.package && (
                          <span className="text-muted-foreground block text-xs">
                            {b.package.name}
                          </span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-muted-foreground">{t.booking.total}</dt>
                      <dd>{formatMoney(b.total, b.currency, digits)}</dd>
                    </div>
                  </dl>
                  {b.services.length > 0 && (
                    <p className="text-muted-foreground text-sm">
                      {t.booking.services}: {b.services.map((s) => s.service.name).join("، ")}
                    </p>
                  )}
                  {isManager && b.status === "AWAITING_HALL_CONFIRMATION" && (
                    <HallBookingActions bookingId={b.id} code={b.code} />
                  )}
                  {cancelText && (
                    <div>
                      <CancelBookingDialog
                        bookingId={b.id}
                        title={fmt(t.booking.cancelTitle, { code: b.code })}
                        refundText={cancelText}
                        hint={t.booking.hallCancelHint}
                        triggerLabel={t.booking.hallCancel}
                        size="sm"
                      />
                    </div>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
