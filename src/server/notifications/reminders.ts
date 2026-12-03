import "server-only";
import { prisma } from "@/lib/prisma";
import { fmt, t } from "@/lib/i18n";
import { addDays, daysBetween, parseIsoDate, toIsoDate, todayIn } from "@/lib/dates";
import { formatDay, formatMoney } from "@/lib/format";
import {
  dueDayThreshold,
  dueHourThreshold,
  hoursLeft,
  reminderKey,
} from "@/lib/notifications/reminders";
import { PENDING_BANK_DEPOSIT } from "@/server/bookings/service";
import type { Settings } from "@/server/settings/defaults";
import { hallStaffIds, notify } from "./notify";

const HOUR = 3_600_000;

export type ReminderSettings = Pick<Settings, "notificationReminders" | "timezone" | "digits">;

/** "اليوم" / "غدًا" / "بعد 7 أيام" for the event reminder text. */
export function relativeDay(days: number): string {
  const m = t.notifications.when;
  if (days <= 0) return m.today;
  if (days === 1) return m.tomorrow;
  if (days === 2) return m.twoDays;
  return fmt(days <= 10 ? m.fewDays : m.manyDays, { n: days });
}

/**
 * S-04: the scheduled reminders of the SPEC §5.3 matrix. Each one is sent once
 * per booking and threshold (dedupeKey), however often the job runs:
 *  - payment deadline near (customer);
 *  - confirmation deadline near (hall manager);
 *  - event reminder (customer; hall manager and staff);
 *  - balance due at the hall while not recorded as paid (customer and manager).
 */
export async function runReminders(settings: ReminderSettings, now: Date = new Date()) {
  const r = settings.notificationReminders;
  const counts = { payment: 0, confirm: 0, event: 0, balance: 0 };
  const day = (d: Date) => formatDay(d, { dateStyle: "long" }, settings.digits);

  // Payment deadline near.
  const payMax = Math.max(0, ...r.paymentHoursBefore);
  if (payMax > 0) {
    const awaiting = await prisma.booking.findMany({
      where: {
        status: "AWAITING_PAYMENT",
        expiresAt: { gt: now, lte: new Date(now.getTime() + payMax * HOUR) },
        // A bank receipt under review freezes the hold: nothing to remind.
        transactions: { none: PENDING_BANK_DEPOSIT },
      },
      include: { hall: { select: { name: true } } },
    });
    for (const b of awaiting) {
      const h = dueHourThreshold(b.createdAt, b.expiresAt!, now, r.paymentHoursBefore);
      if (h === null) continue;
      counts.payment += await notify(prisma, {
        userIds: [b.customerId],
        type: "PAYMENT_DUE_SOON",
        dedupeKey: reminderKey("PAYMENT_DUE_SOON", b.id, h),
        title: t.notifications.paymentDueSoonTitle,
        body: fmt(t.notifications.paymentDueSoonBody, {
          code: b.code,
          hall: b.hall.name,
          date: day(b.date),
          hours: hoursLeft(b.expiresAt!, now),
        }),
        payload: { bookingId: b.id, href: `/account/bookings/${b.code}` },
      });
    }
  }

  // Confirmation deadline near.
  const confMax = Math.max(0, ...r.confirmHoursBefore);
  if (confMax > 0) {
    const awaiting = await prisma.booking.findMany({
      where: {
        status: "AWAITING_HALL_CONFIRMATION",
        confirmDeadline: { gt: now, lte: new Date(now.getTime() + confMax * HOUR) },
      },
      include: { hall: { select: { name: true, managerId: true } } },
    });
    for (const b of awaiting) {
      const start = b.paidAt ?? b.createdAt;
      const h = dueHourThreshold(start, b.confirmDeadline!, now, r.confirmHoursBefore);
      if (h === null) continue;
      counts.confirm += await notify(prisma, {
        userIds: [b.hall.managerId],
        type: "CONFIRM_DUE_SOON",
        dedupeKey: reminderKey("CONFIRM_DUE_SOON", b.id, h, "hall"),
        title: t.notifications.confirmDueSoonTitle,
        body: fmt(t.notifications.confirmDueSoonBody, {
          code: b.code,
          hall: b.hall.name,
          date: day(b.date),
          hours: hoursLeft(b.confirmDeadline!, now),
        }),
        payload: { bookingId: b.id, href: `/hall-dashboard/bookings/${b.code}` },
      });
    }
  }

  // Event and balance reminders (confirmed bookings in the coming days).
  const today = todayIn(settings.timezone, now);
  const dayMax = Math.max(
    0,
    ...r.eventDaysBeforeCustomer,
    ...r.eventDaysBeforeHall,
    r.balanceDaysBefore,
  );
  const upcoming = await prisma.booking.findMany({
    where: {
      status: "CONFIRMED",
      date: { gte: parseIsoDate(today)!, lte: parseIsoDate(addDays(today, dayMax))! },
    },
    include: { hall: { select: { id: true, name: true, managerId: true } } },
  });
  for (const b of upcoming) {
    const days = daysBetween(today, toIsoDate(b.date));
    const vars = {
      code: b.code,
      hall: b.hall.name,
      date: day(b.date),
      when: relativeDay(days),
      period: t.period[b.period],
    };
    const customerHref = `/account/bookings/${b.code}`;
    // Keyed by the event date too, so a rescheduled booking is reminded again.
    const key = `${b.id}@${toIsoDate(b.date)}`;
    const hallHref = `/hall-dashboard/bookings/${b.code}`;

    const dc = dueDayThreshold(days, r.eventDaysBeforeCustomer);
    if (dc !== null)
      counts.event += await notify(prisma, {
        userIds: [b.customerId],
        type: "EVENT_REMINDER",
        dedupeKey: reminderKey("EVENT_REMINDER", key, dc),
        title: t.notifications.eventReminderTitle,
        body: fmt(t.notifications.eventReminderBody, vars),
        payload: { bookingId: b.id, href: customerHref },
      });

    const dh = dueDayThreshold(days, r.eventDaysBeforeHall);
    if (dh !== null)
      counts.event += await notify(prisma, {
        userIds: [b.hall.managerId, ...(await hallStaffIds(prisma, b.hall.id))],
        type: "EVENT_REMINDER",
        dedupeKey: reminderKey("EVENT_REMINDER", key, dh, "hall"),
        title: t.notifications.eventReminderHallTitle,
        body: fmt(t.notifications.eventReminderHallBody, vars),
        payload: { bookingId: b.id, href: hallHref },
      });

    if (!b.balancePaidAt && b.balanceAmount > 0 && days <= r.balanceDaysBefore) {
      const amount = formatMoney(b.balanceAmount, b.currency, settings.digits);
      counts.balance += await notify(prisma, {
        userIds: [b.customerId],
        type: "BALANCE_DUE",
        dedupeKey: reminderKey("BALANCE_DUE", key, null),
        title: t.notifications.balanceDueTitle,
        body: fmt(t.notifications.balanceDueBody, { ...vars, amount }),
        payload: { bookingId: b.id, href: customerHref },
      });
      counts.balance += await notify(prisma, {
        userIds: [b.hall.managerId],
        type: "BALANCE_DUE",
        dedupeKey: reminderKey("BALANCE_DUE", key, null, "hall"),
        title: t.notifications.balanceDueHallTitle,
        body: fmt(t.notifications.balanceDueHallBody, { ...vars, amount }),
        payload: { bookingId: b.id, href: hallHref },
      });
    }
  }
  return counts;
}
