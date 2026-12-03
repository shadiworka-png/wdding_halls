import { fmt, t } from "@/lib/i18n";
import { formatNumber, type DigitStyle } from "@/lib/format";
import { timeLeft } from "@/lib/hall-dashboard/time";

/** Confirmation countdown: always text, amber while running. */
export function Deadline({ at, digits, now }: { at: Date; digits: DigitStyle; now?: Date }) {
  const left = timeLeft(at, now);
  if (!left)
    return (
      <span className="text-danger text-sm font-medium">{t.hallDashboard.overview.overdue}</span>
    );
  const n = (v: number) => formatNumber(v, digits);
  const time =
    left.h > 0
      ? fmt(t.hallDashboard.overview.hoursMinutes, { h: n(left.h), m: n(left.m) })
      : fmt(t.hallDashboard.overview.minutes, { m: n(left.m) });
  return (
    <span className="text-status-pending text-sm font-medium">
      {fmt(t.hallDashboard.overview.timeLeft, { time })}
    </span>
  );
}
