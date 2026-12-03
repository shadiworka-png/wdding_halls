/**
 * Which reminder is due (S-04, SPEC §5.3 matrix). Pure: no DB.
 *
 * Thresholds come from the `notificationReminders` setting. When the job runs
 * late and several thresholds have passed, only the nearest one is sent (one
 * reminder, not a burst). A threshold larger than the whole window is skipped
 * (no "6 hours left" right after a request whose deadline is 4 hours away).
 */
const HOUR = 3_600_000;

/**
 * Hour-based deadlines (payment, hall confirmation).
 * @returns the threshold (hours) to remind for now, or null.
 */
export function dueHourThreshold(
  start: Date,
  deadline: Date,
  now: Date,
  thresholdsHours: readonly number[],
): number | null {
  const remaining = deadline.getTime() - now.getTime();
  if (remaining <= 0) return null;
  const window = deadline.getTime() - start.getTime();
  const due = thresholdsHours
    .filter((h) => h > 0 && window > h * HOUR && remaining <= h * HOUR)
    .sort((a, b) => a - b);
  return due[0] ?? null;
}

/**
 * Day-based reminders before the event (`daysUntil` 0 = today).
 * @returns the threshold (days) to remind for now, or null.
 */
export function dueDayThreshold(
  daysUntil: number,
  thresholdsDays: readonly number[],
): number | null {
  if (daysUntil < 0) return null;
  const due = thresholdsDays.filter((d) => d >= 0 && daysUntil <= d).sort((a, b) => a - b);
  return due[0] ?? null;
}

/** Hours left, rounded up, for the reminder text ("ينتهي خلال 6 ساعات"). */
export function hoursLeft(deadline: Date, now: Date): number {
  return Math.max(1, Math.ceil((deadline.getTime() - now.getTime()) / HOUR));
}

export type ReminderKind =
  "PAYMENT_DUE_SOON" | "CONFIRM_DUE_SOON" | "EVENT_REMINDER" | "BALANCE_DUE";

/** The key that makes each reminder unique per booking, threshold and audience. */
export function reminderKey(
  kind: ReminderKind,
  bookingId: string,
  threshold: number | null,
  audience: "customer" | "hall" = "customer",
): string {
  return [kind, bookingId, audience, threshold ?? "once"].join(":");
}

/** Parses "7, 1" style admin input into sorted unique positive integers. */
export function parseThresholdList(value: string): number[] | null {
  const parts = value
    .split(/[,،\s]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0)) return null;
  return [...new Set(nums)].sort((a, b) => b - a);
}
