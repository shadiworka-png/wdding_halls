import "server-only";
import { randomInt } from "node:crypto";
import { Prisma, type Booking, type Role, type UserStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { fmt, t } from "@/lib/i18n";
import { daysBetween, parseIsoDate, toIsoDate, todayIn } from "@/lib/dates";
import { formatDay, formatMoney } from "@/lib/format";
import { dayTypeFor, priceFor, type PriceRow } from "@/lib/halls/pricing";
import { searchHorizon } from "@/lib/halls/search-params";
import { cancellationQuote, computeQuote, type Canceller } from "@/lib/bookings/money";
import {
  ACTIVE_BOOKING_STATUSES,
  nextBookingStatus,
  type BookingEvent,
  type BookingStatusValue,
} from "@/lib/bookings/state-machine";
import { bookingRequestSchema, rejectBookingSchema } from "@/lib/validation/booking";
import { writeAudit } from "@/server/audit";
import { activeAdminIds, notify } from "@/server/notifications/notify";
import { getPaymentProvider } from "@/server/providers/payment";
import type { Settings } from "@/server/settings/defaults";

/**
 * Booking and deposit (Phase 4, SPEC §4.2–4.4). Every rule is enforced here,
 * on the server:
 *  - only the explicit state machine moves a booking (lib/bookings/state-machine);
 *  - one active booking per hall + date + period (SQL constraints, plus a
 *    per-slot advisory lock and a re-check here and at payment time);
 *  - deposits are paid to the platform; every money movement is a Transaction;
 *  - every financial or decision step writes an AuditLog row.
 * State changes lock the booking row (SELECT … FOR UPDATE) so a customer, the
 * hall and the timeout job can never act on the same booking at once.
 */
export type Actor = { id: string; role: Role; status: UserStatus };

export type BookingErrorCode =
  | "forbidden"
  | "notFound"
  | "validation"
  | "hallNotBookable"
  | "dateOutOfRange"
  | "periodNotOffered"
  | "tooManyGuests"
  | "packageUnavailable"
  | "packageTooSmall"
  | "serviceUnavailable"
  | "slotUnavailable"
  | "tooManyHolds"
  | "bookingExpired"
  | "confirmDeadlinePassed"
  | "invalidBookingTransition"
  | "notCancellable"
  | "eventPassed";

export class BookingError extends Error {
  constructor(
    public readonly code: BookingErrorCode,
    public readonly fieldErrors?: Record<string, string>,
  ) {
    super(code);
    this.name = "BookingError";
  }
}

type Tx = Prisma.TransactionClient;
type BookingSettings = Pick<
  Settings,
  | "depositPercent"
  | "commissionPercent"
  | "paymentTimeoutHours"
  | "confirmTimeoutHours"
  | "cancellationTiers"
  | "hallOrPlatformCancellationRefundPercent"
  | "currency"
  | "timezone"
  | "digits"
  | "weekendDays"
  | "seasons"
  | "calendarMonthsAhead"
  | "maxUnpaidHoldsPerCustomer"
>;

const HOUR = 3_600_000;

function parseOrThrow<S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.join(".") || "form";
    fieldErrors[key] ??= issue.message;
  }
  throw new BookingError("validation", fieldErrors);
}

function assertActive(actor: Actor) {
  if (actor.status !== "ACTIVE") throw new BookingError("forbidden");
}

/** The next status for `event`, or throws: no transition outside the state machine. */
function transition(status: BookingStatusValue, event: BookingEvent): BookingStatusValue {
  const next = nextBookingStatus(status, event);
  if (!next) throw new BookingError("invalidBookingTransition");
  return next;
}

/** Row-locks a booking for the rest of the transaction and returns it fresh. */
async function lockBooking(tx: Tx, bookingId: string) {
  await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId} FOR UPDATE`;
  const booking = await tx.booking.findUnique({
    where: { id: bookingId },
    include: { hall: { select: { id: true, name: true, managerId: true, status: true } } },
  });
  if (!booking) throw new BookingError("notFound");
  return booking;
}

/** Serialises everything that changes one hall's calendar on one date. */
export async function lockSlotDate(tx: Tx, hallId: string, date: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`slot:${hallId}:${date}`}))`;
}

function conflictingPeriods(period: string): ("MORNING" | "EVENING" | "FULL_DAY")[] {
  return period === "FULL_DAY"
    ? ["MORNING", "EVENING", "FULL_DAY"]
    : [period as "MORNING", "FULL_DAY"];
}

function isSlotConflict(e: unknown): boolean {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
    const target = JSON.stringify(e.meta?.target ?? "");
    return !target.includes("code");
  }
  const msg = e instanceof Error ? e.message : "";
  return (
    msg.includes("Booking_no_overlapping_active_slot") ||
    msg.includes("Booking_active_slot_key") ||
    msg.includes("23P01")
  );
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export function newBookingCode(): string {
  let s = "";
  for (let i = 0; i < 6; i++) s += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return `MN-${s}`;
}

function describeBooking(
  b: { code: string; date: Date; hall: { name: string } },
  settings: Pick<Settings, "digits">,
) {
  return {
    code: b.code,
    hall: b.hall.name,
    date: formatDay(b.date, { dateStyle: "long" }, settings.digits),
  };
}

const bookingPath = (code: string) => `/account/bookings/${code}`;

// ─── Refunds ──────────────────────────────────────────────────────────────

/**
 * Refunds `amount` of the booking's deposit through the gateway and records a
 * REFUND transaction. Runs inside the caller's DB transaction: if the gateway
 * refuses, the whole state change rolls back and can be retried.
 */
async function refundDeposit(
  tx: Tx,
  booking: Pick<Booking, "id" | "hallId" | "currency">,
  amount: number,
  actorId: string | null,
  reason: string,
) {
  if (amount <= 0) return null;
  const deposit = await tx.transaction.findFirst({
    where: { bookingId: booking.id, type: "DEPOSIT", status: "SUCCEEDED" },
    orderBy: { createdAt: "asc" },
  });
  if (!deposit?.gatewayRef) return null;
  const { refundId } = await getPaymentProvider().refund({
    paymentId: deposit.gatewayRef,
    amount,
  });
  const refund = await tx.transaction.create({
    data: {
      bookingId: booking.id,
      hallId: booking.hallId,
      type: "REFUND",
      amount,
      currency: booking.currency,
      method: deposit.method,
      status: "SUCCEEDED",
      gatewayRef: refundId,
      createdById: actorId,
    },
  });
  await writeAudit(tx, {
    actorId,
    action: "REFUND_ISSUED",
    entityType: "Booking",
    entityId: booking.id,
    after: { transactionId: refund.id, amount, reason },
  });
  return refund;
}

/** Releases the calendar slot a booking held. */
function freeSlot(tx: Tx, bookingId: string) {
  return tx.calendarSlot.deleteMany({ where: { bookingId } });
}

// ─── Customer: request ────────────────────────────────────────────────────

/**
 * C-07: a customer requests a slot. Validates everything against the hall's
 * live data, prices it on the server, and holds the slot (PENDING) until the
 * payment timeout.
 */
export async function createBooking(
  actor: Actor,
  input: unknown,
  settings: BookingSettings,
  now: Date = new Date(),
) {
  assertActive(actor);
  if (actor.role !== "CUSTOMER") throw new BookingError("forbidden");
  const data = parseOrThrow(bookingRequestSchema, input);

  const hall = await prisma.hall.findUnique({
    where: { id: data.hallId },
    select: {
      id: true,
      name: true,
      managerId: true,
      status: true,
      capacityMax: true,
      pricing: { select: { period: true, dayType: true, price: true } },
      packages: { where: { active: true } },
      services: { where: { active: true } },
    },
  });
  if (!hall || hall.status !== "APPROVED") throw new BookingError("hallNotBookable");

  const today = todayIn(settings.timezone, now);
  if (data.date < today || data.date > searchHorizon(today, settings.calendarMonthsAhead))
    throw new BookingError("dateOutOfRange", { date: "dateOutOfRange" });

  const hallPrice = priceFor(
    hall.pricing as PriceRow[],
    data.period,
    dayTypeFor(data.date, settings),
  );
  if (hallPrice === null)
    throw new BookingError("periodNotOffered", { period: "periodNotOffered" });
  if (data.guests > hall.capacityMax)
    throw new BookingError("tooManyGuests", { guests: "tooManyGuests" });

  const pkg = data.packageId ? hall.packages.find((p) => p.id === data.packageId) : null;
  if (data.packageId && !pkg) throw new BookingError("packageUnavailable");
  if (pkg?.maxGuests && data.guests > pkg.maxGuests)
    throw new BookingError("packageTooSmall", { packageId: "packageTooSmall" });

  const services = data.serviceIds.map((id) => hall.services.find((s) => s.id === id));
  if (services.some((s) => !s)) throw new BookingError("serviceUnavailable");

  const quote = computeQuote({
    hallPrice,
    packagePrice: pkg?.price ?? null,
    services: services.map((s) => ({
      id: s!.id,
      name: s!.name,
      priceType: s!.priceType,
      price: s!.price,
    })),
    guests: data.guests,
    depositPercent: settings.depositPercent,
  });

  // Free slots whose unpaid hold has run out before checking availability.
  await runBookingTimeouts(settings, now, { hallId: hall.id });

  const date = parseIsoDate(data.date)!;
  for (let attempt = 0; ; attempt++) {
    try {
      const booking = await prisma.$transaction(async (tx) => {
        await lockSlotDate(tx, hall.id, data.date);

        const holds = await tx.booking.count({
          where: { customerId: actor.id, status: "AWAITING_PAYMENT" },
        });
        if (holds >= settings.maxUnpaidHoldsPerCustomer) throw new BookingError("tooManyHolds");

        const periods = conflictingPeriods(data.period);
        const blocked = await tx.calendarSlot.count({
          where: { hallId: hall.id, date, period: { in: periods }, state: { not: "AVAILABLE" } },
        });
        const taken = await tx.booking.count({
          where: {
            hallId: hall.id,
            date,
            period: { in: periods },
            status: { in: [...ACTIVE_BOOKING_STATUSES] },
          },
        });
        if (blocked > 0 || taken > 0) throw new BookingError("slotUnavailable");

        const created = await tx.booking.create({
          data: {
            code: newBookingCode(),
            customerId: actor.id,
            hallId: hall.id,
            date,
            period: data.period,
            guests: data.guests,
            packageId: pkg?.id ?? null,
            hallPrice: quote.hallPrice,
            packagePrice: quote.packagePrice,
            servicesTotal: quote.servicesTotal,
            total: quote.total,
            depositPercent: settings.depositPercent,
            commissionPercent: settings.commissionPercent,
            depositAmount: quote.depositAmount,
            balanceAmount: quote.balanceAmount,
            currency: settings.currency,
            status: "AWAITING_PAYMENT",
            expiresAt: new Date(now.getTime() + settings.paymentTimeoutHours * HOUR),
            services: {
              create: quote.services.map((l) => ({
                serviceId: l.serviceId,
                quantity: l.quantity,
                unitPrice: l.unitPrice,
                lineTotal: l.lineTotal,
              })),
            },
          },
        });
        await tx.calendarSlot.upsert({
          where: { hallId_date_period: { hallId: hall.id, date, period: data.period } },
          update: { state: "PENDING", bookingId: created.id, reason: null },
          create: {
            hallId: hall.id,
            date,
            period: data.period,
            state: "PENDING",
            bookingId: created.id,
          },
        });

        const vars = describeBooking({ ...created, hall }, settings);
        await notify(tx, {
          userIds: [actor.id],
          type: "BOOKING_CREATED",
          title: t.notifications.bookingCreatedTitle,
          body: fmt(t.notifications.bookingCreatedBody, {
            ...vars,
            hours: settings.paymentTimeoutHours,
          }),
          payload: { bookingId: created.id, href: bookingPath(created.code) },
        });
        await notify(tx, {
          userIds: [hall.managerId],
          type: "BOOKING_REQUESTED",
          title: t.notifications.bookingRequestedTitle,
          body: fmt(t.notifications.bookingRequestedBody, vars),
          payload: { bookingId: created.id, href: "/hall-dashboard/bookings" },
        });
        return created;
      });
      return booking;
    } catch (e) {
      if (e instanceof BookingError) throw e;
      if (isSlotConflict(e)) throw new BookingError("slotUnavailable");
      // Booking code collision: try again with a new code.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002" && attempt < 3)
        continue;
      throw e;
    }
  }
}

// ─── Customer: deposit payment ────────────────────────────────────────────

/**
 * C-08: starts a deposit payment with the gateway. Re-checks that the
 * booking still holds its slot; each attempt is a PENDING DEPOSIT row.
 */
export async function startDepositPayment(
  actor: Actor,
  bookingId: string,
  settings: BookingSettings,
  now: Date = new Date(),
): Promise<{ checkoutUrl: string; paymentId: string }> {
  assertActive(actor);
  await runBookingTimeouts(settings, now, { bookingId });
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    include: { hall: { select: { name: true, status: true } } },
  });
  if (!booking || booking.customerId !== actor.id) throw new BookingError("notFound");
  if (booking.status === "EXPIRED") throw new BookingError("bookingExpired");
  if (booking.status !== "AWAITING_PAYMENT") throw new BookingError("invalidBookingTransition");
  if (booking.hall.status !== "APPROVED") throw new BookingError("hallNotBookable");

  const payment = await getPaymentProvider().createPayment({
    bookingId: booking.id,
    amount: booking.depositAmount,
    currency: booking.currency,
    description: fmt(t.booking.paymentDescription, { code: booking.code, hall: booking.hall.name }),
    returnUrl: bookingPath(booking.code),
  });
  await prisma.transaction.create({
    data: {
      bookingId: booking.id,
      hallId: booking.hallId,
      type: "DEPOSIT",
      amount: booking.depositAmount,
      currency: booking.currency,
      method: "GATEWAY",
      status: "PENDING",
      gatewayRef: payment.paymentId,
      createdById: actor.id,
    },
  });
  return payment;
}

export type PaymentOutcome =
  | "paid"
  | "failed"
  | "refundedLate" // money arrived after the hold ended: refunded in full
  | "alreadyProcessed";

/**
 * Applies the gateway's result for one payment (webhook or mock checkout).
 * Idempotent: a second call for the same payment changes nothing.
 * Re-checks at payment time that the booking still holds the slot; if it
 * does not (expired, cancelled, hall suspended), the money is refunded.
 */
export async function completeDepositPayment(
  paymentId: string,
  status: "SUCCEEDED" | "FAILED",
  settings: BookingSettings,
  now: Date = new Date(),
): Promise<{ outcome: PaymentOutcome; bookingCode: string }> {
  const txn = await prisma.transaction.findFirst({
    where: { gatewayRef: paymentId, type: "DEPOSIT" },
    select: { id: true, bookingId: true },
  });
  if (!txn?.bookingId) throw new BookingError("notFound");
  const bookingId = txn.bookingId;

  return prisma.$transaction(async (tx) => {
    const booking = await lockBooking(tx, bookingId);
    const deposit = await tx.transaction.findUniqueOrThrow({ where: { id: txn.id } });
    if (deposit.status !== "PENDING")
      return { outcome: "alreadyProcessed", bookingCode: booking.code };

    if (status === "FAILED") {
      await tx.transaction.update({ where: { id: deposit.id }, data: { status: "FAILED" } });
      return { outcome: "failed", bookingCode: booking.code };
    }

    await tx.transaction.update({ where: { id: deposit.id }, data: { status: "SUCCEEDED" } });
    await writeAudit(tx, {
      actorId: null,
      action: "DEPOSIT_RECEIVED",
      entityType: "Booking",
      entityId: booking.id,
      after: { transactionId: deposit.id, amount: deposit.amount, gatewayRef: paymentId },
    });
    const vars = describeBooking(booking, settings);
    const money = formatMoney(deposit.amount, deposit.currency, settings.digits);

    const holdsSlot =
      booking.status === "AWAITING_PAYMENT" &&
      (!booking.expiresAt || booking.expiresAt > now) &&
      booking.hall.status === "APPROVED";

    if (!holdsSlot) {
      // Paid too late (or twice): give the money back.
      if (booking.status === "AWAITING_PAYMENT") {
        await tx.booking.update({
          where: { id: booking.id },
          data: { status: transition(booking.status, "PAYMENT_TIMEOUT") },
        });
        await freeSlot(tx, booking.id);
      }
      await refundLatePayment(tx, booking, deposit.id, deposit.amount, paymentId);
      await notify(tx, {
        userIds: [booking.customerId],
        type: "PAYMENT_REFUNDED_LATE",
        title: t.notifications.lateRefundTitle,
        body: fmt(t.notifications.lateRefundBody, { ...vars, amount: money }),
        payload: { bookingId: booking.id, href: bookingPath(booking.code) },
      });
      return { outcome: "refundedLate", bookingCode: booking.code };
    }

    const confirmDeadline = new Date(now.getTime() + settings.confirmTimeoutHours * HOUR);
    await tx.booking.update({
      where: { id: booking.id },
      data: { status: transition(booking.status, "PAY"), paidAt: now, confirmDeadline },
    });
    await writeAudit(tx, {
      actorId: null,
      action: "BOOKING_PAID",
      entityType: "Booking",
      entityId: booking.id,
      before: { status: booking.status },
      after: {
        status: "AWAITING_HALL_CONFIRMATION",
        confirmDeadline: confirmDeadline.toISOString(),
      },
    });
    await notify(tx, {
      userIds: [booking.customerId],
      type: "DEPOSIT_PAID",
      title: t.notifications.depositPaidTitle,
      body: fmt(t.notifications.depositPaidBody, { ...vars, amount: money }),
      payload: { bookingId: booking.id, href: bookingPath(booking.code) },
    });
    await notify(tx, {
      userIds: [booking.hall.managerId],
      type: "CONFIRM_REQUEST",
      title: t.notifications.confirmRequestTitle,
      body: fmt(t.notifications.confirmRequestBody, {
        ...vars,
        hours: settings.confirmTimeoutHours,
      }),
      payload: { bookingId: booking.id, href: "/hall-dashboard/bookings" },
    });
    await notify(tx, {
      userIds: await activeAdminIds(tx),
      type: "DEPOSIT_RECEIVED",
      title: t.notifications.depositReceivedTitle,
      body: fmt(t.notifications.depositReceivedBody, { ...vars, amount: money }),
      payload: { bookingId: booking.id, href: "/admin/transactions" },
    });
    return { outcome: "paid", bookingCode: booking.code };
  });
}

/** Refunds one specific late deposit (not the booking's first deposit). */
async function refundLatePayment(
  tx: Tx,
  booking: Pick<Booking, "id" | "hallId" | "currency">,
  depositId: string,
  amount: number,
  paymentId: string,
) {
  const { refundId } = await getPaymentProvider().refund({ paymentId, amount });
  const refund = await tx.transaction.create({
    data: {
      bookingId: booking.id,
      hallId: booking.hallId,
      type: "REFUND",
      amount,
      currency: booking.currency,
      method: "GATEWAY",
      status: "SUCCEEDED",
      gatewayRef: refundId,
    },
  });
  await writeAudit(tx, {
    actorId: null,
    action: "REFUND_ISSUED",
    entityType: "Booking",
    entityId: booking.id,
    after: { transactionId: refund.id, depositId, amount, reason: "LATE_PAYMENT" },
  });
}

// ─── Hall: confirm / reject ───────────────────────────────────────────────

function assertHallManager(actor: Actor, booking: { hall: { managerId: string } }) {
  assertActive(actor);
  if (actor.role !== "HALL_MANAGER" || booking.hall.managerId !== actor.id)
    throw new BookingError("forbidden");
}

/** H-07: the hall confirms a paid request within the deadline. The slot becomes BOOKED. */
export async function confirmBooking(
  actor: Actor,
  bookingId: string,
  settings: BookingSettings,
  now: Date = new Date(),
) {
  await runBookingTimeouts(settings, now, { bookingId });
  return prisma.$transaction(async (tx) => {
    const booking = await lockBooking(tx, bookingId);
    assertHallManager(actor, booking);
    if (booking.status === "REJECTED" && !booking.rejectionReason)
      throw new BookingError("confirmDeadlinePassed");
    const next = transition(booking.status, "HALL_CONFIRM");
    if (booking.confirmDeadline && booking.confirmDeadline <= now)
      throw new BookingError("confirmDeadlinePassed");

    await tx.booking.update({
      where: { id: booking.id },
      data: { status: next, confirmedAt: now },
    });
    await tx.calendarSlot.updateMany({
      where: { bookingId: booking.id },
      data: { state: "BOOKED" },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "BOOKING_CONFIRMED",
      entityType: "Booking",
      entityId: booking.id,
      before: { status: booking.status },
      after: { status: next },
    });
    const vars = describeBooking(booking, settings);
    await notify(tx, {
      userIds: [booking.customerId],
      type: "BOOKING_CONFIRMED",
      title: t.notifications.bookingConfirmedTitle,
      body: fmt(t.notifications.bookingConfirmedBody, vars),
      payload: { bookingId: booking.id, href: bookingPath(booking.code) },
    });
    await notify(tx, {
      userIds: await activeAdminIds(tx),
      type: "BOOKING_CONFIRMED",
      title: t.notifications.bookingConfirmedAdminTitle,
      body: fmt(t.notifications.bookingConfirmedBody, vars),
      payload: { bookingId: booking.id },
    });
  });
}

/** H-07: the hall rejects with a reason. Full refund, slot freed. */
export async function rejectBooking(
  actor: Actor,
  input: unknown,
  settings: BookingSettings,
  now: Date = new Date(),
) {
  const { bookingId, reason } = parseOrThrow(rejectBookingSchema, input);
  await runBookingTimeouts(settings, now, { bookingId });
  return prisma.$transaction(async (tx) => {
    const booking = await lockBooking(tx, bookingId);
    assertHallManager(actor, booking);
    await rejectLocked(
      tx,
      booking,
      { actorId: actor.id, reason, event: "HALL_REJECT" },
      settings,
      now,
    );
  });
}

async function rejectLocked(
  tx: Tx,
  booking: Awaited<ReturnType<typeof lockBooking>>,
  by: { actorId: string | null; reason: string | null; event: "HALL_REJECT" | "CONFIRM_TIMEOUT" },
  settings: BookingSettings,
  now: Date,
) {
  const next = transition(booking.status, by.event);
  const refundAmount = booking.depositAmount; // rejection: 100% of the deposit
  await tx.booking.update({
    where: { id: booking.id },
    data: { status: next, rejectionReason: by.reason, refundAmount },
  });
  await freeSlot(tx, booking.id);
  await writeAudit(tx, {
    actorId: by.actorId,
    action: by.event === "HALL_REJECT" ? "BOOKING_REJECTED" : "BOOKING_AUTO_REJECTED",
    entityType: "Booking",
    entityId: booking.id,
    before: { status: booking.status },
    after: { status: next, reason: by.reason, refundAmount, at: now.toISOString() },
  });
  await refundDeposit(tx, booking, refundAmount, by.actorId, by.event);

  const vars = describeBooking(booking, settings);
  const amount = formatMoney(refundAmount, booking.currency, settings.digits);
  await notify(tx, {
    userIds: [booking.customerId],
    type: "BOOKING_REJECTED",
    title: t.notifications.bookingRejectedTitle,
    body: fmt(
      by.event === "HALL_REJECT"
        ? t.notifications.bookingRejectedBody
        : t.notifications.bookingAutoRejectedBody,
      { ...vars, amount, reason: by.reason ?? "" },
    ),
    payload: { bookingId: booking.id, href: bookingPath(booking.code) },
  });
  const adminsAndHall = [
    ...(await activeAdminIds(tx)),
    ...(by.event === "CONFIRM_TIMEOUT" ? [booking.hall.managerId] : []),
  ];
  await notify(tx, {
    userIds: adminsAndHall,
    type: "BOOKING_REJECTED",
    title: t.notifications.bookingRejectedAdminTitle,
    body: fmt(
      by.event === "HALL_REJECT"
        ? t.notifications.bookingRejectedAdminBody
        : t.notifications.bookingAutoRejectedAdminBody,
      vars,
    ),
    payload: { bookingId: booking.id },
  });
}

// ─── Cancellation ─────────────────────────────────────────────────────────

/** Who is cancelling, from the actor's relation to the booking; null if they may not. */
function cancellerFor(
  actor: Actor,
  booking: { customerId: string; hall: { managerId: string } },
): Canceller | null {
  if (actor.status !== "ACTIVE") return null;
  if (actor.role === "CUSTOMER" && booking.customerId === actor.id) return "CUSTOMER";
  if (actor.role === "HALL_MANAGER" && booking.hall.managerId === actor.id) return "HALL";
  if (actor.role === "ADMIN") return "PLATFORM";
  return null;
}

function quoteFor(
  booking: Pick<Booking, "status" | "depositAmount" | "date">,
  by: Canceller,
  settings: BookingSettings,
  now: Date,
) {
  const daysBefore = daysBetween(todayIn(settings.timezone, now), toIsoDate(booking.date));
  return cancellationQuote({
    status: booking.status,
    by,
    depositAmount: booking.depositAmount,
    daysBefore,
    tiers: settings.cancellationTiers,
    hallOrPlatformPercent: settings.hallOrPlatformCancellationRefundPercent,
  });
}

/**
 * C-10: what cancelling would refund right now, shown before the customer
 * confirms. Same maths as cancelBooking().
 */
export function cancellationPreview(
  actor: Actor,
  booking: Pick<Booking, "status" | "depositAmount" | "date" | "customerId"> & {
    hall: { managerId: string };
  },
  settings: BookingSettings,
  now: Date = new Date(),
) {
  const by = cancellerFor(actor, booking);
  if (!by) return null;
  return quoteFor(booking, by, settings, now);
}

/** C-10 / H-15: cancels a booking and refunds per policy (SPEC §4.3). */
export async function cancelBooking(
  actor: Actor,
  bookingId: string,
  settings: BookingSettings,
  now: Date = new Date(),
) {
  await runBookingTimeouts(settings, now, { bookingId });
  return prisma.$transaction(async (tx) => {
    const booking = await lockBooking(tx, bookingId);
    const by = cancellerFor(actor, booking);
    if (!by) throw new BookingError(actor.role === "CUSTOMER" ? "notFound" : "forbidden");
    const quote = quoteFor(booking, by, settings, now);
    if (!quote.allowed) throw new BookingError(quote.reason);
    const next = transition(booking.status, "CANCEL");
    const paid = booking.status !== "AWAITING_PAYMENT";

    await tx.booking.update({
      where: { id: booking.id },
      data: {
        status: next,
        cancelledBy: by,
        cancelledAt: now,
        refundAmount: paid ? quote.refundAmount : null,
      },
    });
    await freeSlot(tx, booking.id);
    await writeAudit(tx, {
      actorId: actor.id,
      action: "BOOKING_CANCELLED",
      entityType: "Booking",
      entityId: booking.id,
      before: { status: booking.status },
      after: {
        status: next,
        by,
        refundPercent: quote.refundPercent,
        refundAmount: quote.refundAmount,
        retainedAmount: quote.retainedAmount,
      },
    });
    if (paid) await refundDeposit(tx, booking, quote.refundAmount, actor.id, `CANCELLED_BY_${by}`);

    const vars = describeBooking(booking, settings);
    const amount = formatMoney(quote.refundAmount, booking.currency, settings.digits);
    const body = fmt(t.notifications.bookingCancelledBody, {
      ...vars,
      by: t.booking.cancelledBy[by],
      amount,
    });
    await notify(tx, {
      userIds: [
        booking.customerId,
        booking.hall.managerId,
        ...(paid ? await activeAdminIds(tx) : []),
      ],
      type: "BOOKING_CANCELLED",
      title: t.notifications.bookingCancelledTitle,
      body,
      payload: { bookingId: booking.id },
    });
    return quote;
  });
}

// ─── Timeouts (S-01, S-02, S-03) ──────────────────────────────────────────

export type TimeoutScope = { hallId?: string; bookingId?: string };

/**
 * The scheduled job, also run on demand for one hall or booking before it is
 * shown or changed, so a missed cron run never leaves a stale hold:
 *  - unpaid requests past the payment timeout -> EXPIRED, slot freed;
 *  - paid requests past the confirmation deadline -> REJECTED, 100% refund;
 *  - confirmed bookings whose event date has passed -> COMPLETED.
 */
export async function runBookingTimeouts(
  settings: BookingSettings,
  now: Date = new Date(),
  scope: TimeoutScope = {},
) {
  const where: Prisma.BookingWhereInput = {};
  if (scope.hallId) where.hallId = scope.hallId;
  if (scope.bookingId) where.id = scope.bookingId;
  const today = parseIsoDate(todayIn(settings.timezone, now))!;

  const [toExpire, toReject, toComplete] = await Promise.all([
    prisma.booking.findMany({
      where: { ...where, status: "AWAITING_PAYMENT", expiresAt: { lte: now } },
      select: { id: true },
    }),
    prisma.booking.findMany({
      where: { ...where, status: "AWAITING_HALL_CONFIRMATION", confirmDeadline: { lte: now } },
      select: { id: true },
    }),
    prisma.booking.findMany({
      where: { ...where, status: "CONFIRMED", date: { lt: today } },
      select: { id: true },
    }),
  ]);

  let expired = 0;
  let rejected = 0;
  let completed = 0;

  for (const { id } of toExpire) {
    await prisma.$transaction(async (tx) => {
      const b = await lockBooking(tx, id);
      if (b.status !== "AWAITING_PAYMENT" || !b.expiresAt || b.expiresAt > now) return;
      const next = transition(b.status, "PAYMENT_TIMEOUT");
      await tx.booking.update({ where: { id }, data: { status: next } });
      await freeSlot(tx, id);
      const vars = describeBooking(b, settings);
      await notify(tx, {
        userIds: [b.customerId],
        type: "BOOKING_EXPIRED",
        title: t.notifications.bookingExpiredTitle,
        body: fmt(t.notifications.bookingExpiredBody, vars),
        payload: { bookingId: id, href: bookingPath(b.code) },
      });
      await notify(tx, {
        userIds: [b.hall.managerId],
        type: "BOOKING_EXPIRED",
        title: t.notifications.bookingExpiredTitle,
        body: fmt(t.notifications.bookingExpiredHallBody, vars),
        payload: { bookingId: id },
      });
      expired++;
    });
  }

  for (const { id } of toReject) {
    await prisma.$transaction(async (tx) => {
      const b = await lockBooking(tx, id);
      if (
        b.status !== "AWAITING_HALL_CONFIRMATION" ||
        !b.confirmDeadline ||
        b.confirmDeadline > now
      )
        return;
      await rejectLocked(
        tx,
        b,
        { actorId: null, reason: null, event: "CONFIRM_TIMEOUT" },
        settings,
        now,
      );
      rejected++;
    });
  }

  for (const { id } of toComplete) {
    await prisma.$transaction(async (tx) => {
      const b = await lockBooking(tx, id);
      if (b.status !== "CONFIRMED" || b.date >= today) return;
      const next = transition(b.status, "EVENT_PASSED");
      await tx.booking.update({ where: { id }, data: { status: next } });
      await writeAudit(tx, {
        actorId: null,
        action: "BOOKING_COMPLETED",
        entityType: "Booking",
        entityId: id,
        before: { status: b.status },
        after: { status: next },
      });
      completed++;
    });
  }

  return { expired, rejected, completed };
}

/** Days from today (platform time zone) to an event date; for display. */
export function daysUntil(date: Date, settings: Pick<Settings, "timezone">, now = new Date()) {
  return daysBetween(todayIn(settings.timezone, now), toIsoDate(date));
}
