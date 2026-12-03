import type { Metadata } from "next";
import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/format";
import { todayIn } from "@/lib/dates";
import { BOOKING_STATUSES } from "@/lib/bookings/state-machine";
import { can } from "@/lib/hall-dashboard/permissions";
import { bookingFilterSchema, type BookingFilterKey } from "@/lib/validation/hall-dashboard";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { runBookingTimeouts } from "@/server/bookings/service";
import { cancelDialogText } from "@/server/bookings/view";
import { listDashboardHalls } from "@/server/hall-dashboard/access";
import { listHallBookings } from "@/server/hall-dashboard/bookings";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { NativeSelect } from "@/components/ui/native-select";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { HallBookingActions } from "@/components/bookings/hall-booking-actions";
import { CancelBookingDialog } from "@/components/bookings/cancel-booking-dialog";
import { BookingWhen } from "@/components/hall-dashboard/booking-when";
import { Deadline } from "@/components/hall-dashboard/deadline";
import { HallSelect } from "@/components/hall-dashboard/hall-select";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: t.hallDashboard.bookings.title };
export const dynamic = "force-dynamic";

const QUICK: BookingFilterKey[] = ["action", "upcoming", "all"];

function filterLabel(key: BookingFilterKey) {
  return key in t.hallDashboard.bookings.filters
    ? t.hallDashboard.bookings.filters[key as keyof typeof t.hallDashboard.bookings.filters]
    : t.booking.status[key as keyof typeof t.booking.status];
}

/**
 * H-07 / H-08: bookings on the user's halls, filtered by status, hall and
 * event dates. Managers confirm, reject or cancel; staff only view.
 */
export default async function HallBookingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await requireRole(["HALL_MANAGER", "HALL_STAFF"]);
  const settings = await getSettings();
  const { digits } = settings;
  const filter = bookingFilterSchema.parse(await searchParams);
  const halls = await listDashboardHalls(user);
  const now = new Date();
  for (const h of halls) await runBookingTimeouts(settings, now, { hallId: h.id });
  const bookings = await listHallBookings(user, filter, todayIn(settings.timezone, now));
  const accessByHall = new Map(halls.map((h) => [h.id, h.access]));
  const b_ = t.hallDashboard.bookings;

  const href = (key: BookingFilterKey) => {
    const p = new URLSearchParams({ filter: key });
    if (filter.hall) p.set("hall", filter.hall);
    if (filter.from) p.set("from", filter.from);
    if (filter.to) p.set("to", filter.to);
    return `/hall-dashboard/bookings?${p}`;
  };

  return (
    <>
      <PageHeader
        title={b_.title}
        subtitle={user.role === "HALL_MANAGER" ? b_.subtitle : b_.staffSubtitle}
      />

      <nav aria-label={b_.statusLabel} className="mb-4 flex flex-wrap gap-2">
        {QUICK.map((key) => (
          <Link
            key={key}
            href={href(key)}
            aria-current={filter.filter === key ? "page" : undefined}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm",
              filter.filter === key
                ? "border-primary bg-primary-soft text-primary font-semibold"
                : "border-border",
            )}
          >
            {filterLabel(key)}
          </Link>
        ))}
      </nav>

      <form
        method="get"
        action="/hall-dashboard/bookings"
        className="border-border bg-surface mb-6 grid gap-4 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-5"
      >
        <Field id="f-status" label={b_.statusLabel}>
          <NativeSelect name="filter" defaultValue={filter.filter}>
            {[...QUICK, ...BOOKING_STATUSES].map((key) => (
              <option key={key} value={key}>
                {filterLabel(key)}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field id="f-hall" label={b_.hall}>
          <HallSelect id="f-hall" halls={halls} value={filter.hall} allLabel={b_.allHalls} />
        </Field>
        <Field id="f-from" label={b_.from}>
          <Input type="date" name="from" defaultValue={filter.from} dir="ltr" />
        </Field>
        <Field id="f-to" label={b_.to}>
          <Input type="date" name="to" defaultValue={filter.to} dir="ltr" />
        </Field>
        <div className="flex items-end gap-2">
          <Button type="submit">{b_.apply}</Button>
          <Button asChild variant="ghost">
            <Link href="/hall-dashboard/bookings">{b_.reset}</Link>
          </Button>
        </div>
      </form>

      <p className="text-muted-foreground mb-4 text-sm" aria-live="polite">
        {fmt(b_.count, { n: formatNumber(bookings.length, digits) })}
      </p>

      {bookings.length === 0 ? (
        <EmptyState
          icon={<CalendarCheck />}
          title={b_.emptyFiltered}
          description={b_.emptyFilteredHint}
        />
      ) : (
        <ul className="flex flex-col gap-4">
          {bookings.map((b) => {
            const access = accessByHall.get(b.hall.id) ?? null;
            const decide = can(access, "decideBookings");
            const cancelText =
              can(access, "cancelBookings") && b.status === "CONFIRMED"
                ? cancelDialogText(user, { ...b, customerId: "" }, settings)
                : null;
            return (
              <li key={b.id}>
                <Card className="flex flex-col gap-4 p-5" data-testid={`hall-booking-${b.code}`}>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                      <Link
                        href={`/hall-dashboard/bookings/${b.code}`}
                        className="text-primary font-mono text-sm font-semibold underline-offset-4 hover:underline"
                        dir="ltr"
                      >
                        {b.code}
                      </Link>
                      <span className="font-semibold">{b.hall.name}</span>
                      <BookingStatusBadge status={b.status} />
                    </div>
                    {b.status === "AWAITING_HALL_CONFIRMATION" && b.confirmDeadline && (
                      <Deadline at={b.confirmDeadline} digits={digits} now={now} />
                    )}
                  </div>
                  <dl className="grid gap-3 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-muted-foreground">{t.booking.when}</dt>
                      <dd>
                        <BookingWhen date={b.date} period={b.period} digits={digits} />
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
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex flex-wrap gap-2">
                      {decide && b.status === "AWAITING_HALL_CONFIRMATION" && (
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
                    </div>
                    <Link
                      href={`/hall-dashboard/bookings/${b.code}`}
                      className="text-primary text-sm font-medium underline-offset-4 hover:underline"
                    >
                      {b_.details}
                      <span className="sr-only"> {b.code}</span>
                    </Link>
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
