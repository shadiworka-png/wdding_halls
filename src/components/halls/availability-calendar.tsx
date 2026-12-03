"use client";

import * as React from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { t, fmt } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import type { DaySummary } from "@/lib/halls/availability";
import type { CalendarDayView, CalendarMonthView } from "@/lib/halls/calendar-view";
import { SlotStatusBadge } from "@/components/ui/badge";

const summaryStyle: Record<DaySummary, string> = {
  AVAILABLE: "bg-status-available-soft text-status-available",
  PARTIAL: "bg-surface text-status-available border border-dashed border-status-available",
  PENDING: "bg-status-pending-soft text-status-pending",
  BOOKED: "bg-status-booked-soft text-status-booked",
  CLOSED: "bg-status-closed-soft text-status-closed",
  PAST: "bg-muted/50 text-muted-foreground",
};

const LEGEND: DaySummary[] = ["AVAILABLE", "PARTIAL", "PENDING", "BOOKED", "CLOSED"];

function dayAriaLabel(day: CalendarDayView) {
  return `${fmt(t.calendar.dayLabel, {
    date: day.gregorianLabel,
    status: t.calendar.summary[day.summary],
  })} (${day.hijriLabel})`;
}

/**
 * Monthly availability calendar (SPEC §5.1): month grid on larger screens,
 * week view on mobile. Each day carries a text label as well as a colour.
 * Choosing a day lists its periods with their state and price.
 */
export function AvailabilityCalendar({
  view,
  prevHref,
  nextHref,
  initialDate,
  bookPath,
}: {
  view: CalendarMonthView;
  prevHref: string | null;
  nextHref: string | null;
  initialDate?: string;
  /** Booking form path; each free period links to it with date and period filled in. */
  bookPath?: string;
}) {
  const days = view.weeks.flat();
  const initial = days.find((d) => d.date === initialDate && d.inMonth) ?? null;
  const [selected, setSelected] = React.useState<string | null>(initial?.date ?? null);
  const startWeek = Math.max(
    0,
    view.weeks.findIndex((w) =>
      w.some((d) => d.date === (initial?.date ?? null) || (!initial && d.isToday)),
    ),
  );
  const [week, setWeek] = React.useState(startWeek);
  const selectedDay = days.find((d) => d.date === selected) ?? null;

  const dayButton = (day: CalendarDayView, layout: "grid" | "list") => (
    <button
      type="button"
      onClick={() => setSelected(day.date)}
      aria-pressed={selected === day.date}
      className={cn(
        "focus-visible:outline-ring w-full rounded-md text-start transition-shadow focus-visible:outline-2 focus-visible:outline-offset-2",
        summaryStyle[day.summary],
        selected === day.date && "ring-primary ring-2 ring-offset-1",
        day.isToday && "font-bold",
        layout === "grid"
          ? "flex min-h-20 flex-col gap-0.5 p-1.5 sm:p-2"
          : "flex items-center justify-between gap-3 px-4 py-3",
      )}
    >
      {/* The name is the sr-only sentence; the compact visible cell is hidden from screen readers. */}
      <span className="sr-only">{dayAriaLabel(day)}</span>
      {layout === "grid" ? (
        <span aria-hidden className="contents">
          <span className="flex items-baseline justify-between gap-1">
            <span className="text-base">{day.dayNumber}</span>
            <span className="text-[0.7rem]">
              {day.hijriMonth ? `${day.hijriDay} ${day.hijriMonth}` : day.hijriDay}
            </span>
          </span>
          <span className="mt-auto text-[0.7rem] leading-tight font-semibold">
            {t.calendar.summary[day.summary]}
          </span>
        </span>
      ) : (
        <span aria-hidden className="contents">
          <span className="flex flex-col">
            <span>{day.gregorianLabel}</span>
            <span className="text-xs">{day.hijriLabel}</span>
          </span>
          <span className="shrink-0 text-sm font-semibold">{t.calendar.summary[day.summary]}</span>
        </span>
      )}
    </button>
  );

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between gap-3">
        <MonthLink href={prevHref} label={t.calendar.previousMonth} icon="prev" />
        <div className="text-center">
          <p className="text-lg font-semibold" aria-live="polite">
            {view.title}
          </p>
          <p className="text-muted-foreground text-sm">{view.hijriTitle}</p>
        </div>
        <MonthLink href={nextHref} label={t.calendar.nextMonth} icon="next" />
      </div>

      {/* Month grid (tablet and up) */}
      <table className="hidden w-full table-fixed border-separate border-spacing-1 sm:table">
        <caption className="sr-only">
          {t.calendar.title}: {view.title}
        </caption>
        <thead>
          <tr>
            {view.weekdays.map((w) => (
              <th key={w} scope="col" className="text-muted-foreground pb-1 text-xs font-medium">
                {w}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {view.weeks.map((w, i) => (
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

      {/* Week view (mobile) */}
      <div className="flex flex-col gap-3 sm:hidden">
        <div className="flex items-center justify-between">
          <button
            type="button"
            className="text-primary inline-flex items-center gap-1 text-sm font-medium disabled:opacity-40"
            onClick={() => setWeek((n) => n - 1)}
            disabled={week === 0}
          >
            <ChevronRight className="size-4" aria-hidden />
            {t.calendar.previousWeek}
          </button>
          <button
            type="button"
            className="text-primary inline-flex items-center gap-1 text-sm font-medium disabled:opacity-40"
            onClick={() => setWeek((n) => n + 1)}
            disabled={week >= view.weeks.length - 1}
          >
            {t.calendar.nextWeek}
            <ChevronLeft className="size-4" aria-hidden />
          </button>
        </div>
        <ul className="flex flex-col gap-2">
          {(view.weeks[week] ?? [])
            .filter((d) => d.inMonth)
            .map((day) => (
              <li key={day.date}>{dayButton(day, "list")}</li>
            ))}
        </ul>
      </div>

      <div>
        <p className="sr-only">{t.calendar.legend}</p>
        <ul className="flex flex-wrap gap-2 text-xs">
          {LEGEND.map((s) => (
            <li key={s} className={cn("rounded-full px-2.5 py-1 font-semibold", summaryStyle[s])}>
              {t.calendar.summary[s]}
            </li>
          ))}
        </ul>
      </div>

      <section
        aria-live="polite"
        className="border-border bg-muted/40 rounded-lg border p-4"
        data-testid="calendar-day-detail"
      >
        {selectedDay ? (
          <DayDetail day={selectedDay} bookPath={bookPath} />
        ) : (
          <p className="text-muted-foreground text-sm">{t.calendar.pickDay}</p>
        )}
      </section>
    </div>
  );
}

function DayDetail({ day, bookPath }: { day: CalendarDayView; bookPath?: string }) {
  const anyFree = !day.past && day.periods.some((p) => p.state === "AVAILABLE");
  return (
    <div className="flex flex-col gap-3">
      <div>
        <h3 className="font-semibold">
          {fmt(t.calendar.selectedDay, { date: day.gregorianLabel })}
        </h3>
        <p className="text-muted-foreground text-sm">
          {day.hijriLabel} · {t.calendar.dayType[day.dayType]}
        </p>
      </div>
      {day.past ? (
        <p className="text-muted-foreground text-sm">{t.calendar.pastDay}</p>
      ) : day.periods.length === 0 ? (
        <p className="text-muted-foreground text-sm">{t.calendar.noPeriods}</p>
      ) : (
        <ul className="divide-border flex flex-col divide-y">
          {day.periods.map((p) => (
            <li key={p.period} className="flex items-center justify-between gap-3 py-2">
              <span className="font-medium">{t.period[p.period]}</span>
              <span className="flex flex-wrap items-center justify-end gap-3">
                <span className="text-sm">{p.price}</span>
                <SlotStatusBadge state={p.state} />
                {bookPath && !day.past && p.state === "AVAILABLE" && (
                  <Link
                    href={`${bookPath}?date=${day.date}&period=${p.period}`}
                    className="bg-primary text-primary-foreground focus-visible:outline-ring rounded-md px-3 py-1.5 text-sm font-semibold hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2"
                    aria-label={fmt(t.calendar.bookPeriod, { period: t.period[p.period] })}
                  >
                    {t.calendar.book}
                  </Link>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      {anyFree && bookPath && (
        <p className="text-muted-foreground text-sm">{t.calendar.bookHint}</p>
      )}
    </div>
  );
}

function MonthLink({
  href,
  label,
  icon,
}: {
  href: string | null;
  label: string;
  icon: "prev" | "next";
}) {
  // RTL: "previous" points right, "next" points left.
  const Icon = icon === "prev" ? ChevronRight : ChevronLeft;
  const cls =
    "inline-flex size-10 items-center justify-center rounded-md border border-input bg-surface";
  return href ? (
    <Link href={href} scroll={false} aria-label={label} className={cn(cls, "hover:bg-muted")}>
      <Icon className="size-5" aria-hidden />
    </Link>
  ) : (
    <span aria-hidden className={cn(cls, "opacity-40")}>
      <Icon className="size-5" />
    </span>
  );
}
