"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { DaySummary, PeriodValue, SlotStateValue } from "@/lib/halls/availability";
import type { BookingStatusValue } from "@/lib/bookings/state-machine";
import { blockSlotAction, unblockSlotAction } from "@/server/hall-dashboard/actions";
import { SlotStatusBadge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FormError } from "@/components/auth/form-error";
import { BookingStatusBadge } from "@/components/bookings/booking-status-badge";
import { useDashboardAction } from "./use-dashboard-action";

export type ManagerPeriodView = {
  period: PeriodValue;
  state: SlotStateValue;
  booking: { code: string; status: BookingStatusValue; customerName: string } | null;
  closed: { reason: string | null } | null;
  canBlock: boolean;
  canUnblock: boolean;
};

export type ManagerDayView = {
  date: string;
  inMonth: boolean;
  past: boolean;
  isToday: boolean;
  summary: DaySummary;
  dayNumber: string;
  hijriDay: string;
  gregorianLabel: string;
  hijriLabel: string;
  periods: ManagerPeriodView[];
};

const summaryStyle: Record<DaySummary, string> = {
  AVAILABLE: "bg-status-available-soft text-status-available",
  PARTIAL: "bg-surface text-status-available border border-dashed border-status-available",
  PENDING: "bg-status-pending-soft text-status-pending",
  BOOKED: "bg-status-booked-soft text-status-booked",
  CLOSED: "bg-status-closed-soft text-status-closed",
  PAST: "bg-muted/50 text-muted-foreground",
};

/**
 * H-06 / H-08: the hall's month for its own staff. Every day shows its
 * three periods; choosing a day lists who holds each period and lets a user
 * with the right close or re-open free periods. Text labels, never colour alone.
 */
export function ManagerCalendar({
  hallId,
  title,
  hijriTitle,
  weekdays,
  weeks,
  prevHref,
  nextHref,
  canBlockDates,
  initialDate,
}: {
  hallId: string;
  title: string;
  hijriTitle: string;
  weekdays: string[];
  weeks: ManagerDayView[][];
  prevHref: string;
  nextHref: string;
  canBlockDates: boolean;
  initialDate?: string;
}) {
  const c = t.hallDashboard.calendar;
  const days = weeks.flat().filter((d) => d.inMonth);
  const [selected, setSelected] = React.useState<string | null>(
    days.find((d) => d.date === initialDate)?.date ?? days.find((d) => d.isToday)?.date ?? null,
  );
  const selectedDay = days.find((d) => d.date === selected) ?? null;

  const dayButton = (day: ManagerDayView, layout: "grid" | "list") => (
    <button
      type="button"
      onClick={() => setSelected(day.date)}
      aria-pressed={selected === day.date}
      data-date={day.date}
      className={cn(
        "focus-visible:outline-ring w-full rounded-md text-start focus-visible:outline-2 focus-visible:outline-offset-2",
        summaryStyle[day.summary],
        selected === day.date && "ring-primary ring-2 ring-offset-1",
        day.isToday && "font-bold",
        layout === "grid"
          ? "flex min-h-24 flex-col gap-1 p-1.5 sm:p-2"
          : "flex items-center justify-between gap-3 px-4 py-3",
      )}
    >
      {/* The name is the sr-only sentence; the compact visible cell is hidden from screen readers. */}
      <span className="sr-only">{`${day.gregorianLabel} (${day.hijriLabel}): ${c.summary[day.summary]}`}</span>
      {layout === "grid" ? (
        <span aria-hidden className="contents">
          <span className="flex items-baseline justify-between gap-1">
            <span className="text-base">{day.dayNumber}</span>
            <span className="text-[0.7rem]">{day.hijriDay}</span>
          </span>
          <span className="text-[0.7rem] leading-tight font-semibold">
            {c.summary[day.summary]}
          </span>
          <span className="mt-auto flex flex-wrap gap-1 text-[0.65rem]" aria-hidden>
            {day.periods
              .filter((p) => p.booking || p.closed)
              .map((p) => (
                <span key={p.period} className="bg-surface/80 rounded px-1">
                  {t.period[p.period]}: {p.booking ? p.booking.code.slice(-4) : t.slotState.CLOSED}
                </span>
              ))}
          </span>
        </span>
      ) : (
        <span aria-hidden className="contents">
          <span className="flex flex-col">
            <span>{day.gregorianLabel}</span>
            <span className="text-xs">{day.hijriLabel}</span>
          </span>
          <span className="shrink-0 text-sm font-semibold">{c.summary[day.summary]}</span>
        </span>
      )}
    </button>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          href={prevHref}
          className="text-primary inline-flex items-center gap-1 text-sm font-medium"
        >
          <ChevronRight className="size-4" aria-hidden />
          {t.calendar.previousMonth}
        </Link>
        <div className="text-center">
          <p className="text-lg font-semibold" aria-live="polite">
            {title}
          </p>
          <p className="text-muted-foreground text-sm">{hijriTitle}</p>
        </div>
        <Link
          href={nextHref}
          className="text-primary inline-flex items-center gap-1 text-sm font-medium"
        >
          {t.calendar.nextMonth}
          <ChevronLeft className="size-4" aria-hidden />
        </Link>
      </div>

      <table className="hidden w-full table-fixed border-separate border-spacing-1 sm:table">
        <caption className="sr-only">
          {c.title}: {title}
        </caption>
        <thead>
          <tr>
            {weekdays.map((w) => (
              <th key={w} scope="col" className="text-muted-foreground pb-1 text-xs font-medium">
                {w}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {weeks.map((w, i) => (
            <tr key={i}>
              {w.map((day) => (
                <td key={day.date} className="align-top">
                  {day.inMonth ? (
                    dayButton(day, "grid")
                  ) : (
                    <span aria-hidden className="text-muted-foreground block p-2 text-sm">
                      {day.dayNumber}
                    </span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="flex max-h-96 flex-col gap-2 overflow-y-auto sm:hidden">
        {days.map((day) => (
          <li key={day.date}>{dayButton(day, "list")}</li>
        ))}
      </ul>

      <section
        aria-live="polite"
        className="border-border bg-muted/40 rounded-lg border p-4"
        data-testid="manager-day-detail"
      >
        {selectedDay ? (
          <DayPanel
            key={selectedDay.date}
            hallId={hallId}
            day={selectedDay}
            canBlockDates={canBlockDates}
          />
        ) : (
          <p className="text-muted-foreground text-sm">{c.pickDay}</p>
        )}
      </section>
    </div>
  );
}

function DayPanel({
  hallId,
  day,
  canBlockDates,
}: {
  hallId: string;
  day: ManagerDayView;
  canBlockDates: boolean;
}) {
  const c = t.hallDashboard.calendar;
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h2 className="font-semibold">
          {fmt(t.calendar.selectedDay, { date: day.gregorianLabel })}
        </h2>
        <p className="text-muted-foreground text-sm">{day.hijriLabel}</p>
      </div>
      {day.past && <p className="text-muted-foreground text-sm">{c.pastDay}</p>}
      {!day.past && !canBlockDates && (
        <p className="text-muted-foreground text-sm">{c.noBlockRight}</p>
      )}
      <ul className="divide-border flex flex-col divide-y">
        {day.periods.map((p) => (
          <PeriodRow
            key={p.period}
            hallId={hallId}
            date={day.date}
            p={p}
            canBlockDates={canBlockDates}
          />
        ))}
      </ul>
    </div>
  );
}

function PeriodRow({
  hallId,
  date,
  p,
  canBlockDates,
}: {
  hallId: string;
  date: string;
  p: ManagerPeriodView;
  canBlockDates: boolean;
}) {
  const c = t.hallDashboard.calendar;
  const action = useDashboardAction();
  const [reason, setReason] = React.useState("");
  const periodName = t.period[p.period];
  const note = p.booking
    ? null
    : p.closed
      ? p.closed.reason
        ? fmt(c.closedReason, { reason: p.closed.reason })
        : c.closedNoReason
      : p.state === "CLOSED"
        ? c.closedByFullDay
        : p.state !== "AVAILABLE"
          ? c.heldByOther
          : null;

  return (
    <li className="flex flex-col gap-2 py-3" data-testid={`period-${p.period}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="font-medium">{periodName}</span>
        <SlotStatusBadge state={p.state} />
      </div>
      {p.booking && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Link
            href={`/hall-dashboard/bookings/${p.booking.code}`}
            className="text-primary font-medium underline-offset-4 hover:underline"
          >
            {fmt(c.heldBy, { code: p.booking.code, name: p.booking.customerName })}
          </Link>
          <BookingStatusBadge status={p.booking.status} />
        </div>
      )}
      {note && <p className="text-muted-foreground text-sm">{note}</p>}
      {canBlockDates && p.canBlock && (
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            action.run(() => blockSlotAction({ hallId, date, period: p.period, reason }));
          }}
        >
          <label className="flex min-w-48 flex-1 flex-col gap-1 text-sm">
            <span>{c.blockReason}</span>
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={200}
              aria-label={`${c.blockReason} – ${periodName}`}
            />
          </label>
          <Button type="submit" size="sm" variant="outline" disabled={action.pending}>
            {action.pending ? c.blocking : fmt(c.blockPeriod, { period: periodName })}
          </Button>
        </form>
      )}
      {canBlockDates && p.canUnblock && (
        <div>
          <Button
            size="sm"
            variant="outline"
            disabled={action.pending}
            onClick={() => action.run(() => unblockSlotAction({ hallId, date, period: p.period }))}
          >
            {action.pending ? c.unblocking : fmt(c.unblockPeriod, { period: periodName })}
          </Button>
        </div>
      )}
      <FormError message={action.formError} />
    </li>
  );
}
