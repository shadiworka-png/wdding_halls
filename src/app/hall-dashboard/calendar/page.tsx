import type { Metadata } from "next";
import { CalendarDays } from "lucide-react";
import { t } from "@/lib/i18n";
import { formatDay } from "@/lib/format";
import {
  addDays,
  addMonths,
  firstDayOfMonth,
  formatMonthKey,
  monthOf,
  parseIsoDate,
  parseMonth,
  todayIn,
} from "@/lib/dates";
import { searchHorizon } from "@/lib/halls/search-params";
import { buildManagerMonth } from "@/lib/hall-dashboard/calendar";
import { can } from "@/lib/hall-dashboard/permissions";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { runBookingTimeouts } from "@/server/bookings/service";
import { listDashboardHalls } from "@/server/hall-dashboard/access";
import { getHallCalendarData } from "@/server/hall-dashboard/calendar";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { HallSelect } from "@/components/hall-dashboard/hall-select";
import { ManagerCalendar, type ManagerDayView } from "@/components/hall-dashboard/manager-calendar";

export const metadata: Metadata = { title: t.hallDashboard.calendar.title };
export const dynamic = "force-dynamic";

/** H-06 / H-08: month calendar of one hall, with closing and re-opening periods. */
export default async function HallCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ hall?: string; month?: string; date?: string }>;
}) {
  const user = await requireRole(["HALL_MANAGER", "HALL_STAFF"]);
  const settings = await getSettings();
  const sp = await searchParams;
  const halls = await listDashboardHalls(user);
  const c = t.hallDashboard.calendar;
  if (halls.length === 0) {
    return (
      <>
        <PageHeader title={c.title} subtitle={c.subtitle} />
        <EmptyState icon={<CalendarDays />} title={c.noHalls} />
      </>
    );
  }
  const hall = halls.find((h) => h.id === sp.hall) ?? halls[0]!;
  const now = new Date();
  await runBookingTimeouts(settings, now, { hallId: hall.id });
  const today = todayIn(settings.timezone, now);
  const month =
    parseMonth(sp.month) ?? (sp.date && parseIsoDate(sp.date) ? monthOf(sp.date) : monthOf(today));

  const { digits } = settings;
  const first = firstDayOfMonth(month);
  const gridFrom = addDays(first, -7);
  const gridTo = addDays(firstDayOfMonth(addMonths(month, 1)), 7);
  const data = await getHallCalendarData(hall.id, gridFrom, gridTo);
  const weeks = buildManagerMonth({
    month,
    weekStartsOn: settings.weekStartsOn,
    today,
    horizon: searchHorizon(today, settings.calendarMonthsAhead),
    rows: data.rows,
    bookings: data.bookings,
  });

  const hijri = (d: Date, o: Intl.DateTimeFormatOptions) =>
    formatDay(d, o, digits, "islamic-umalqura");
  const views: ManagerDayView[][] = weeks.map((w) =>
    w.map((day) => {
      const d = parseIsoDate(day.date)!;
      return {
        date: day.date,
        inMonth: day.inMonth,
        past: day.past,
        isToday: day.isToday,
        summary: day.summary,
        dayNumber: formatDay(d, { day: "numeric" }, digits),
        hijriDay: hijri(d, { day: "numeric", month: "short" }),
        gregorianLabel: formatDay(
          d,
          { weekday: "long", day: "numeric", month: "long", year: "numeric" },
          digits,
        ),
        hijriLabel: hijri(d, { day: "numeric", month: "long", year: "numeric" }),
        periods: day.periods.map((p) => ({
          period: p.period,
          state: p.state,
          booking: p.booking
            ? {
                code: p.booking.code,
                status: p.booking.status,
                customerName: p.booking.customerName,
              }
            : null,
          closed: p.closed,
          canBlock: p.canBlock,
          canUnblock: p.canUnblock,
        })),
      };
    }),
  );
  const firstDate = parseIsoDate(first)!;
  const lastDate = parseIsoDate(addDays(firstDayOfMonth(addMonths(month, 1)), -1))!;
  const hStart = hijri(firstDate, { month: "long", year: "numeric" });
  const hEnd = hijri(lastDate, { month: "long", year: "numeric" });
  const monthHref = (m: typeof month) =>
    `/hall-dashboard/calendar?hall=${hall.id}&month=${formatMonthKey(m)}`;

  return (
    <>
      <PageHeader title={c.title} subtitle={c.subtitle} />
      {halls.length > 1 && (
        <form method="get" className="mb-6 flex flex-wrap items-end gap-3">
          <Field id="cal-hall" label={c.hall} className="min-w-64">
            <HallSelect id="cal-hall" halls={halls} value={hall.id} />
          </Field>
          <input type="hidden" name="month" value={formatMonthKey(month)} />
          <Button type="submit" variant="outline">
            {c.show}
          </Button>
        </form>
      )}
      <Card className="p-4 sm:p-6">
        <h2 className="mb-4 text-xl font-semibold">{hall.name}</h2>
        <ManagerCalendar
          key={`${hall.id}-${formatMonthKey(month)}`}
          hallId={hall.id}
          title={formatDay(firstDate, { month: "long", year: "numeric" }, digits)}
          hijriTitle={hStart === hEnd ? hStart : `${hStart} – ${hEnd}`}
          weekdays={(weeks[0] ?? []).map((d) =>
            formatDay(parseIsoDate(d.date)!, { weekday: "short" }, digits),
          )}
          weeks={views}
          prevHref={monthHref(addMonths(month, -1))}
          nextHref={monthHref(addMonths(month, 1))}
          canBlockDates={can(hall.access, "blockDates")}
          initialDate={sp.date}
        />
      </Card>
    </>
  );
}
