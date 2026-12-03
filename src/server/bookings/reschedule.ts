import "server-only";
import type { Period } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fmt, t } from "@/lib/i18n";
import { parseIsoDate, toIsoDate, todayIn } from "@/lib/dates";
import { formatDay } from "@/lib/format";
import { dayTypeFor, priceFor, type PriceRow } from "@/lib/halls/pricing";
import { searchHorizon } from "@/lib/halls/search-params";
import {
  overlappingPeriods,
  rescheduleEligibility,
  rescheduleTargetError,
} from "@/lib/bookings/reschedule";
import {
  rescheduleDecisionSchema,
  rescheduleRequestSchema,
  rescheduleWithdrawSchema,
} from "@/lib/validation/engagement";
import { ACTIVE_BOOKING_STATUSES } from "@/lib/bookings/state-machine";
import { writeAudit } from "@/server/audit";
import { hallStaffIds, notify } from "@/server/notifications/notify";
import {
  EngagementError,
  assertActive,
  parseOrThrow,
  type EngagementActor as Actor,
} from "@/server/engagement/errors";
import type { Settings } from "@/server/settings/defaults";
import { lockBooking, lockSlotDate, type Tx } from "./service";

/**
 * C-15: one free move of a confirmed booking to another free date and period
 * at the same hall, asked ≥ `rescheduleMinDaysBefore` days ahead, approved by
 * the hall manager within `rescheduleResponseHours` (else it expires).
 *
 *  - While pending, the new slot is held: a CalendarSlot (PENDING) pointing
 *    at the booking, so nobody else can request it. The booking keeps its
 *    current date until the hall approves.
 *  - On approval the booking moves (date / period), the old slot is freed
 *    and the new one becomes BOOKED, all in one transaction under both
 *    dates' slot locks. Money is unchanged (no new price, no fee).
 *  - The booking status never changes: rescheduling is not a state transition.
 */
export type RescheduleSettings = Pick<
  Settings,
  | "timezone"
  | "digits"
  | "calendarMonthsAhead"
  | "weekendDays"
  | "seasons"
  | "rescheduleMinDaysBefore"
  | "rescheduleMaxPerBooking"
  | "rescheduleResponseHours"
>;

const HOUR = 3_600_000;
const bookingPath = (code: string) => `/account/bookings/${code}`;
const hallBookingPath = (code: string) => `/hall-dashboard/bookings/${code}`;

function slotText(date: Date, period: Period, digits: Settings["digits"]) {
  return `${formatDay(date, { dateStyle: "long" }, digits)} (${t.period[period]})`;
}

/** Whether this booking may ask for a reschedule now, and why not. */
export async function rescheduleStatusFor(
  booking: { id: string; status: string; date: Date },
  settings: RescheduleSettings,
  now: Date = new Date(),
) {
  const requests = await prisma.rescheduleRequest.findMany({
    where: { bookingId: booking.id },
    orderBy: { createdAt: "desc" },
  });
  const eligibility = rescheduleEligibility({
    status: booking.status,
    eventDate: toIsoDate(booking.date),
    today: todayIn(settings.timezone, now),
    minDaysBefore: settings.rescheduleMinDaysBefore,
    approvedCount: requests.filter((r) => r.status === "APPROVED").length,
    maxPerBooking: settings.rescheduleMaxPerBooking,
    hasPending: requests.some((r) => r.status === "PENDING"),
  });
  return {
    eligibility,
    pending: requests.find((r) => r.status === "PENDING") ?? null,
    latest: requests[0] ?? null,
    history: requests,
  };
}

/** C-15: the customer asks to move a confirmed booking. Holds the new slot. */
export async function requestReschedule(
  actor: Actor,
  input: unknown,
  settings: RescheduleSettings,
  now: Date = new Date(),
) {
  assertActive(actor);
  if (actor.role !== "CUSTOMER") throw new EngagementError("forbidden");
  const data = parseOrThrow(rescheduleRequestSchema, input);
  const today = todayIn(settings.timezone, now);

  return prisma.$transaction(async (tx) => {
    const booking = await lockBooking(tx, data.bookingId);
    if (booking.customerId !== actor.id) throw new EngagementError("notFound");
    const requests = await tx.rescheduleRequest.findMany({
      where: { bookingId: booking.id },
      select: { status: true },
    });
    const ok = rescheduleEligibility({
      status: booking.status,
      eventDate: toIsoDate(booking.date),
      today,
      minDaysBefore: settings.rescheduleMinDaysBefore,
      approvedCount: requests.filter((r) => r.status === "APPROVED").length,
      maxPerBooking: settings.rescheduleMaxPerBooking,
      hasPending: requests.some((r) => r.status === "PENDING"),
    });
    if (!ok.ok) throw new EngagementError(ok.reason);
    if (booking.hall.status !== "APPROVED") throw new EngagementError("hallNotBookable");

    const targetError = rescheduleTargetError({
      from: { date: toIsoDate(booking.date), period: booking.period },
      to: { date: data.date, period: data.period },
      today,
      horizon: searchHorizon(today, settings.calendarMonthsAhead),
    });
    if (targetError) throw new EngagementError(targetError, { date: targetError });

    const pricing = await tx.pricing.findMany({
      where: { hallId: booking.hallId },
      select: { period: true, dayType: true, price: true },
    });
    if (priceFor(pricing as PriceRow[], data.period, dayTypeFor(data.date, settings)) === null)
      throw new EngagementError("periodNotOffered", { period: "periodNotOffered" });

    const to = parseIsoDate(data.date)!;
    await lockSlotDate(tx, booking.hallId, data.date);
    const periods = overlappingPeriods(data.period);
    // The booking's own current slot (same date, other half) does not count.
    const blocked = await tx.calendarSlot.count({
      where: {
        hallId: booking.hallId,
        date: to,
        period: { in: periods },
        state: { not: "AVAILABLE" },
        OR: [{ bookingId: null }, { bookingId: { not: booking.id } }],
      },
    });
    const taken = await tx.booking.count({
      where: {
        id: { not: booking.id },
        hallId: booking.hallId,
        date: to,
        period: { in: periods },
        status: { in: [...ACTIVE_BOOKING_STATUSES] },
      },
    });
    if (blocked > 0 || taken > 0) throw new EngagementError("slotUnavailable");

    const deadline = new Date(now.getTime() + settings.rescheduleResponseHours * HOUR);
    const request = await tx.rescheduleRequest.create({
      data: {
        bookingId: booking.id,
        requestedById: actor.id,
        fromDate: booking.date,
        fromPeriod: booking.period,
        toDate: to,
        toPeriod: data.period,
        note: data.note,
        deadline,
      },
    });
    // Hold the new slot (a stale AVAILABLE row may exist for it).
    await tx.calendarSlot.upsert({
      where: { hallId_date_period: { hallId: booking.hallId, date: to, period: data.period } },
      update: { state: "PENDING", bookingId: booking.id, reason: null },
      create: {
        hallId: booking.hallId,
        date: to,
        period: data.period,
        state: "PENDING",
        bookingId: booking.id,
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "RESCHEDULE_REQUESTED",
      entityType: "Booking",
      entityId: booking.id,
      after: {
        requestId: request.id,
        from: { date: toIsoDate(booking.date), period: booking.period },
        to: { date: data.date, period: data.period },
        deadline: deadline.toISOString(),
      },
    });
    await notify(tx, {
      userIds: [booking.hall.managerId],
      type: "RESCHEDULE_REQUESTED",
      title: t.notifications.rescheduleRequestedTitle,
      body: fmt(t.notifications.rescheduleRequestedBody, {
        code: booking.code,
        hall: booking.hall.name,
        from: slotText(booking.date, booking.period, settings.digits),
        to: slotText(to, data.period, settings.digits),
        hours: settings.rescheduleResponseHours,
      }),
      payload: { bookingId: booking.id, href: hallBookingPath(booking.code) },
    });
    return request;
  });
}

/** Locks the booking of a request and returns both, fresh. */
async function lockRequest(tx: Tx, requestId: string) {
  const r = await tx.rescheduleRequest.findUnique({
    where: { id: requestId },
    select: { bookingId: true },
  });
  if (!r) throw new EngagementError("notFound");
  const booking = await lockBooking(tx, r.bookingId);
  const request = await tx.rescheduleRequest.findUniqueOrThrow({ where: { id: requestId } });
  return { booking, request };
}

/** Frees the slot a pending request held (never the booking's current slot). */
async function releaseHeldSlot(
  tx: Tx,
  booking: { id: string; hallId: string },
  request: { toDate: Date; toPeriod: Period },
) {
  await tx.calendarSlot.deleteMany({
    where: {
      hallId: booking.hallId,
      date: request.toDate,
      period: request.toPeriod,
      bookingId: booking.id,
      state: "PENDING",
    },
  });
}

/** C-15: the hall manager approves (booking moves) or declines (held slot freed). */
export async function decideReschedule(
  actor: Actor,
  input: unknown,
  settings: RescheduleSettings,
  now: Date = new Date(),
) {
  assertActive(actor);
  if (actor.role !== "HALL_MANAGER") throw new EngagementError("forbidden");
  const { requestId, decision, reason } = parseOrThrow(rescheduleDecisionSchema, input);

  return prisma.$transaction(async (tx) => {
    const { booking, request } = await lockRequest(tx, requestId);
    if (booking.hall.managerId !== actor.id) throw new EngagementError("notFound");
    if (request.status !== "PENDING" || request.deadline <= now)
      throw new EngagementError("rescheduleClosed");
    if (booking.status !== "CONFIRMED") throw new EngagementError("notConfirmed");

    const vars = {
      code: booking.code,
      hall: booking.hall.name,
      from: slotText(request.fromDate, request.fromPeriod, settings.digits),
      to: slotText(request.toDate, request.toPeriod, settings.digits),
      reason,
    };

    if (decision === "DECLINE") {
      await tx.rescheduleRequest.update({
        where: { id: request.id },
        data: { status: "DECLINED", declineReason: reason, decidedById: actor.id, decidedAt: now },
      });
      await releaseHeldSlot(tx, booking, request);
      await writeAudit(tx, {
        actorId: actor.id,
        action: "RESCHEDULE_DECLINED",
        entityType: "Booking",
        entityId: booking.id,
        after: { requestId: request.id, reason },
      });
      await notify(tx, {
        userIds: [booking.customerId],
        type: "RESCHEDULE_DECLINED",
        title: t.notifications.rescheduleDeclinedTitle,
        body: fmt(t.notifications.rescheduleDeclinedBody, vars),
        payload: { bookingId: booking.id, href: bookingPath(booking.code) },
      });
      return { status: "DECLINED" as const };
    }

    // Both dates' locks, in a fixed order so two moves can never deadlock.
    const dates = [...new Set([toIsoDate(booking.date), toIsoDate(request.toDate)])].sort();
    for (const d of dates) await lockSlotDate(tx, booking.hallId, d);

    await tx.calendarSlot.deleteMany({
      where: {
        bookingId: booking.id,
        NOT: { date: request.toDate, period: request.toPeriod },
      },
    });
    const held = await tx.calendarSlot.updateMany({
      where: {
        hallId: booking.hallId,
        date: request.toDate,
        period: request.toPeriod,
        bookingId: booking.id,
      },
      data: { state: "BOOKED" },
    });
    if (held.count !== 1) throw new EngagementError("slotUnavailable");
    await tx.booking.update({
      where: { id: booking.id },
      data: { date: request.toDate, period: request.toPeriod },
    });
    await tx.rescheduleRequest.update({
      where: { id: request.id },
      data: { status: "APPROVED", decidedById: actor.id, decidedAt: now },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "RESCHEDULE_APPROVED",
      entityType: "Booking",
      entityId: booking.id,
      before: { date: toIsoDate(booking.date), period: booking.period },
      after: {
        date: toIsoDate(request.toDate),
        period: request.toPeriod,
        requestId: request.id,
      },
    });
    await notify(tx, {
      userIds: [booking.customerId],
      type: "RESCHEDULE_APPROVED",
      title: t.notifications.rescheduleApprovedTitle,
      body: fmt(t.notifications.rescheduleApprovedBody, vars),
      payload: { bookingId: booking.id, href: bookingPath(booking.code) },
    });
    await notify(tx, {
      userIds: await hallStaffIds(tx, booking.hallId),
      type: "RESCHEDULE_APPROVED",
      title: t.notifications.rescheduleMovedTitle,
      body: fmt(t.notifications.rescheduleMovedBody, vars),
      payload: { bookingId: booking.id, href: hallBookingPath(booking.code) },
    });
    return { status: "APPROVED" as const };
  });
}

/** C-15: the customer withdraws a pending request; the held slot is freed. */
export async function withdrawReschedule(actor: Actor, input: unknown, now: Date = new Date()) {
  assertActive(actor);
  if (actor.role !== "CUSTOMER") throw new EngagementError("forbidden");
  const { requestId } = parseOrThrow(rescheduleWithdrawSchema, input);
  return prisma.$transaction(async (tx) => {
    const { booking, request } = await lockRequest(tx, requestId);
    if (booking.customerId !== actor.id) throw new EngagementError("notFound");
    if (request.status !== "PENDING") throw new EngagementError("rescheduleClosed");
    await tx.rescheduleRequest.update({
      where: { id: request.id },
      data: { status: "CANCELLED", decidedAt: now },
    });
    await releaseHeldSlot(tx, booking, request);
    await writeAudit(tx, {
      actorId: actor.id,
      action: "RESCHEDULE_WITHDRAWN",
      entityType: "Booking",
      entityId: booking.id,
      after: { requestId: request.id },
    });
  });
}

/** The pending request of a hall's booking, for the hall's booking page. */
export function pendingRescheduleFor(bookingId: string) {
  return prisma.rescheduleRequest.findFirst({ where: { bookingId, status: "PENDING" } });
}
