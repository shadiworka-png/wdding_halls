import "server-only";
import { randomInt, randomUUID } from "node:crypto";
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
import { activeAdminIds, hallStaffIds, notify } from "@/server/notifications/notify";
import { getPaymentProvider } from "@/server/providers/payment";
import { getStorage } from "@/server/storage";
import { checkUpload } from "@/lib/files";
import { requestReview } from "@/server/reviews/service";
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
  | "eventPassed"
  | "receiptPending"
  | "bankTransferDisabled"
  | "fileEmpty"
  | "fileTooLarge"
  | "fileType";

export class BookingError extends Error {
  constructor(
    public readonly code: BookingErrorCode,
    public readonly fieldErrors?: Record<string, string>,
  ) {
    super(code);
    this.name = "BookingError";
  }
}

export type Tx = Prisma.TransactionClient;
export type BookingSettings = Pick<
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

/** A bank-transfer deposit whose receipt waits for admin review (C-08). */
export const PENDING_BANK_DEPOSIT = {
  type: "DEPOSIT",
  method: "BANK_TRANSFER",
  status: "PENDING",
} as const satisfies Prisma.TransactionWhereInput;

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
export async function lockBooking(tx: Tx, bookingId: string) {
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
const hallBookingPath = (code: string) => `/hall-dashboard/bookings/${code}`;
const adminBookingPath = (code: string) => `/admin/bookings/${code}`;

// ─── Refunds ──────────────────────────────────────────────────────────────

/**
 * Refunds `amount` of the booking's deposit and records a REFUND transaction.
 * Runs inside the caller's DB transaction.
 *  - Gateway deposit: refunded through the gateway at once (SUCCEEDED); if
 *    the gateway refuses, the whole state change rolls back and can be retried.
 *  - Bank-transfer deposit: there is no gateway to send it back, so the
 *    refund is recorded as PENDING; the admin sends it by bank transfer and
 *    marks it sent (Phase 6, /admin/refunds).
 */
export async function refundDeposit(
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
  if (!deposit) return null;
  return issueRefundFor(tx, booking, deposit, amount, actorId, { reason });
}

/** Sends (gateway) or queues (bank transfer) a refund against one specific deposit. */
async function issueRefundFor(
  tx: Tx,
  booking: Pick<Booking, "id" | "hallId" | "currency">,
  deposit: {
    id: string;
    method: "GATEWAY" | "BANK_TRANSFER" | "CASH_AT_HALL";
    gatewayRef: string | null;
  },
  amount: number,
  actorId: string | null,
  audit: Record<string, string>,
) {
  const viaGateway = deposit.method === "GATEWAY" && !!deposit.gatewayRef;
  const gatewayRef = viaGateway
    ? (await getPaymentProvider().refund({ paymentId: deposit.gatewayRef!, amount })).refundId
    : null;
  const refund = await tx.transaction.create({
    data: {
      bookingId: booking.id,
      hallId: booking.hallId,
      type: "REFUND",
      amount,
      currency: booking.currency,
      method: viaGateway ? "GATEWAY" : "BANK_TRANSFER",
      status: viaGateway ? "SUCCEEDED" : "PENDING",
      gatewayRef,
      createdById: actorId,
    },
  });
  await writeAudit(tx, {
    actorId,
    action: viaGateway ? "REFUND_ISSUED" : "REFUND_QUEUED",
    entityType: "Booking",
    entityId: booking.id,
    after: { transactionId: refund.id, depositId: deposit.id, amount, ...audit },
  });
  if (!viaGateway)
    await notify(tx, {
      userIds: await activeAdminIds(tx),
      type: "REFUND_TO_SEND",
      title: t.notifications.refundToSendTitle,
      body: fmt(t.notifications.refundToSendBody, {
        amount: formatMoney(amount, booking.currency),
      }),
      payload: { bookingId: booking.id, href: "/admin/refunds" },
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
          userIds: [hall.managerId, ...(await hallStaffIds(tx, hall.id))],
          type: "BOOKING_REQUESTED",
          title: t.notifications.bookingRequestedTitle,
          body: fmt(t.notifications.bookingRequestedBody, vars),
          payload: { bookingId: created.id, href: hallBookingPath(created.code) },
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
  if (await hasPendingBankDeposit(prisma, booking.id)) throw new BookingError("receiptPending");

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

/**
 * C-08: the customer paid the deposit by bank transfer to the platform's
 * account and uploads the receipt (image or PDF, checked by content). The
 * receipt is a PENDING BANK_TRANSFER deposit; the hold is frozen (no expiry)
 * until the admin verifies or rejects it (A-03). One receipt at a time.
 */
export async function submitBankReceipt(
  actor: Actor,
  bookingId: string,
  file: { bytes: Uint8Array; name: string },
  settings: BookingSettings & Pick<Settings, "bankTransfer" | "maxDocumentBytes">,
  now: Date = new Date(),
) {
  assertActive(actor);
  if (actor.role !== "CUSTOMER") throw new BookingError("forbidden");
  if (!settings.bankTransfer.enabled) throw new BookingError("bankTransferDisabled");
  await runBookingTimeouts(settings, now, { bookingId });
  const check = checkUpload(file.bytes, "document", settings.maxDocumentBytes);
  if (!check.ok) throw new BookingError(check.error);

  const owner = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: { customerId: true },
  });
  if (!owner || owner.customerId !== actor.id) throw new BookingError("notFound");

  const key = `private/receipts/${bookingId}/${randomUUID()}.${check.type.ext}`;
  const storage = getStorage();
  await storage.put(key, file.bytes, check.type.mime);
  try {
    return await prisma.$transaction(async (tx) => {
      const booking = await lockBooking(tx, bookingId);
      if (booking.status === "EXPIRED") throw new BookingError("bookingExpired");
      if (booking.status !== "AWAITING_PAYMENT") throw new BookingError("invalidBookingTransition");
      if (booking.expiresAt && booking.expiresAt <= now) throw new BookingError("bookingExpired");
      if (booking.hall.status !== "APPROVED") throw new BookingError("hallNotBookable");
      if (await hasPendingBankDeposit(tx, booking.id)) throw new BookingError("receiptPending");

      const deposit = await tx.transaction.create({
        data: {
          bookingId: booking.id,
          hallId: booking.hallId,
          type: "DEPOSIT",
          amount: booking.depositAmount,
          currency: booking.currency,
          method: "BANK_TRANSFER",
          status: "PENDING",
          receiptUrl: key,
          createdById: actor.id,
        },
      });
      await writeAudit(tx, {
        actorId: actor.id,
        action: "BANK_RECEIPT_SUBMITTED",
        entityType: "Booking",
        entityId: booking.id,
        after: {
          transactionId: deposit.id,
          amount: deposit.amount,
          fileName: file.name.slice(0, 200),
        },
      });
      await notify(tx, {
        userIds: await activeAdminIds(tx),
        type: "BANK_RECEIPT_SUBMITTED",
        title: t.notifications.receiptSubmittedTitle,
        body: fmt(t.notifications.receiptSubmittedBody, {
          ...describeBooking(booking, settings),
          amount: formatMoney(deposit.amount, deposit.currency, settings.digits),
        }),
        payload: { bookingId: booking.id, href: "/admin/payments" },
      });
      return deposit;
    });
  } catch (e) {
    await storage.delete(key).catch(() => undefined);
    if (
      isSlotConflict(e) ||
      (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
    )
      throw new BookingError("receiptPending");
    throw e;
  }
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
    const outcome = await applySucceededDeposit(tx, booking, deposit, null, settings, now);
    return { outcome, bookingCode: booking.code };
  });
}

/**
 * The deposit has arrived (gateway success, or a bank receipt the admin
 * verified): re-checks that the booking still holds its slot, then moves it
 * to AWAITING_HALL_CONFIRMATION. If it no longer holds the slot (expired,
 * cancelled, hall suspended, paid twice), the money is refunded instead.
 * The caller has locked the booking and marked the deposit SUCCEEDED.
 */
export async function applySucceededDeposit(
  tx: Tx,
  booking: Awaited<ReturnType<typeof lockBooking>>,
  deposit: {
    id: string;
    amount: number;
    currency: string;
    method: "GATEWAY" | "BANK_TRANSFER" | "CASH_AT_HALL";
    gatewayRef: string | null;
  },
  actorId: string | null,
  settings: BookingSettings,
  now: Date,
): Promise<"paid" | "refundedLate"> {
  await writeAudit(tx, {
    actorId,
    action: "DEPOSIT_RECEIVED",
    entityType: "Booking",
    entityId: booking.id,
    after: {
      transactionId: deposit.id,
      amount: deposit.amount,
      method: deposit.method,
      gatewayRef: deposit.gatewayRef,
    },
  });
  const vars = describeBooking(booking, settings);
  const money = formatMoney(deposit.amount, deposit.currency, settings.digits);

  // A bank receipt is only accepted before the hold runs out, and the hold
  // is frozen while the admin reviews it, so its deadline is not re-checked.
  const holdsSlot =
    booking.status === "AWAITING_PAYMENT" &&
    (deposit.method === "BANK_TRANSFER" || !booking.expiresAt || booking.expiresAt > now) &&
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
    await refundLatePayment(tx, booking, deposit);
    await notify(tx, {
      userIds: [booking.customerId],
      type: "PAYMENT_REFUNDED_LATE",
      title: t.notifications.lateRefundTitle,
      body: fmt(t.notifications.lateRefundBody, { ...vars, amount: money }),
      payload: { bookingId: booking.id, href: bookingPath(booking.code) },
    });
    return "refundedLate";
  }

  const confirmDeadline = new Date(now.getTime() + settings.confirmTimeoutHours * HOUR);
  await tx.booking.update({
    where: { id: booking.id },
    data: { status: transition(booking.status, "PAY"), paidAt: now, confirmDeadline },
  });
  await writeAudit(tx, {
    actorId,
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
    payload: { bookingId: booking.id, href: hallBookingPath(booking.code) },
  });
  await notify(tx, {
    userIds: await activeAdminIds(tx),
    type: "DEPOSIT_RECEIVED",
    title: t.notifications.depositReceivedTitle,
    body: fmt(t.notifications.depositReceivedBody, { ...vars, amount: money }),
    payload: { bookingId: booking.id, href: adminBookingPath(booking.code) },
  });
  return "paid";
}

/** Refunds one specific late deposit (not the booking's first deposit). */
async function refundLatePayment(
  tx: Tx,
  booking: Pick<Booking, "id" | "hallId" | "currency">,
  deposit: {
    id: string;
    amount: number;
    method: "GATEWAY" | "BANK_TRANSFER" | "CASH_AT_HALL";
    gatewayRef: string | null;
  },
) {
  await issueRefundFor(tx, booking, deposit, deposit.amount, null, { reason: "LATE_PAYMENT" });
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
    await confirmLocked(tx, booking, next, { actorId: actor.id, byPlatform: false }, settings, now);
  });
}

/**
 * Confirms a locked, paid booking: slot BOOKED, audit, notifications. Used by
 * the hall (H-07) and by the admin overriding an unanswered request in a
 * dispute (A-07); the caller has checked the transition and the deadline.
 */
export async function confirmLocked(
  tx: Tx,
  booking: Awaited<ReturnType<typeof lockBooking>>,
  next: BookingStatusValue,
  by: { actorId: string; byPlatform: boolean },
  settings: BookingSettings,
  now: Date,
) {
  await tx.booking.update({
    where: { id: booking.id },
    data: { status: next, confirmedAt: now },
  });
  await tx.calendarSlot.updateMany({
    where: { bookingId: booking.id },
    data: { state: "BOOKED" },
  });
  await writeAudit(tx, {
    actorId: by.actorId,
    action: by.byPlatform ? "BOOKING_CONFIRMED_BY_PLATFORM" : "BOOKING_CONFIRMED",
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
    userIds: by.byPlatform ? [booking.hall.managerId] : await activeAdminIds(tx),
    type: "BOOKING_CONFIRMED",
    title: by.byPlatform
      ? t.notifications.bookingConfirmedByPlatformTitle
      : t.notifications.bookingConfirmedAdminTitle,
    body: fmt(t.notifications.bookingConfirmedBody, vars),
    payload: {
      bookingId: booking.id,
      href: by.byPlatform ? hallBookingPath(booking.code) : adminBookingPath(booking.code),
    },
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
    payload: { bookingId: booking.id, href: adminBookingPath(booking.code) },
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
  reason?: string,
) {
  await runBookingTimeouts(settings, now, { bookingId });
  return prisma.$transaction(async (tx) => {
    const booking = await lockBooking(tx, bookingId);
    return cancelLocked(tx, booking, actor, settings, now, reason);
  });
}

/** True while a bank-transfer receipt for this booking waits for the admin. */
export async function hasPendingBankDeposit(db: Tx | typeof prisma, bookingId: string) {
  const n = await db.transaction.count({ where: { bookingId, ...PENDING_BANK_DEPOSIT } });
  return n > 0;
}

/**
 * Cancels a locked booking and refunds per policy. Shared by customers,
 * halls and the platform (admin cancellation and dispute resolution).
 */
export async function cancelLocked(
  tx: Tx,
  booking: Awaited<ReturnType<typeof lockBooking>>,
  actor: Actor,
  settings: BookingSettings,
  now: Date,
  reason?: string,
) {
  const by = cancellerFor(actor, booking);
  if (!by) throw new BookingError(actor.role === "CUSTOMER" ? "notFound" : "forbidden");
  const quote = quoteFor(booking, by, settings, now);
  if (!quote.allowed) throw new BookingError(quote.reason);
  const next = transition(booking.status, "CANCEL");
  const paid = booking.status !== "AWAITING_PAYMENT";
  // Money may be on its way by bank transfer: settle the receipt first.
  if (!paid && (await hasPendingBankDeposit(tx, booking.id)))
    throw new BookingError("receiptPending");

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
  // A reschedule request dies with the booking (its held slot was freed above).
  await tx.rescheduleRequest.updateMany({
    where: { bookingId: booking.id, status: "PENDING" },
    data: { status: "CANCELLED", decidedAt: now },
  });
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
      ...(reason ? { reason } : {}),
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
    userIds: [booking.customerId],
    type: "BOOKING_CANCELLED",
    title: t.notifications.bookingCancelledTitle,
    body,
    payload: { bookingId: booking.id, href: bookingPath(booking.code) },
  });
  await notify(tx, {
    userIds: [booking.hall.managerId],
    type: "BOOKING_CANCELLED",
    title: t.notifications.bookingCancelledTitle,
    body,
    payload: { bookingId: booking.id, href: hallBookingPath(booking.code) },
  });
  // Staff see the freed date but not the money (H-14).
  await notify(tx, {
    userIds: await hallStaffIds(tx, booking.hallId),
    type: "BOOKING_CANCELLED",
    title: t.notifications.bookingCancelledTitle,
    body: fmt(t.notifications.bookingCancelledStaffBody, vars),
    payload: { bookingId: booking.id, href: hallBookingPath(booking.code) },
  });
  if (paid)
    await notify(tx, {
      userIds: await activeAdminIds(tx),
      type: "BOOKING_CANCELLED",
      title: t.notifications.bookingCancelledTitle,
      body,
      payload: { bookingId: booking.id, href: adminBookingPath(booking.code) },
    });
  return quote;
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

  const [toExpire, toReject, toComplete, reschedulesDue] = await Promise.all([
    prisma.booking.findMany({
      where: {
        ...where,
        status: "AWAITING_PAYMENT",
        expiresAt: { lte: now },
        // A bank receipt sent in time freezes the hold until the admin decides.
        transactions: { none: PENDING_BANK_DEPOSIT },
      },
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
    prisma.rescheduleRequest.findMany({
      where: {
        status: "PENDING",
        deadline: { lte: now },
        ...(scope.bookingId ? { bookingId: scope.bookingId } : {}),
        ...(scope.hallId ? { booking: { hallId: scope.hallId } } : {}),
      },
      select: { id: true, bookingId: true },
    }),
  ]);

  let expired = 0;
  let rejected = 0;
  let completed = 0;

  for (const { id } of toExpire) {
    await prisma.$transaction(async (tx) => {
      const b = await lockBooking(tx, id);
      if (b.status !== "AWAITING_PAYMENT" || !b.expiresAt || b.expiresAt > now) return;
      if (await hasPendingBankDeposit(tx, id)) return;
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
        userIds: [b.hall.managerId, ...(await hallStaffIds(tx, b.hallId))],
        type: "BOOKING_EXPIRED",
        title: t.notifications.bookingExpiredTitle,
        body: fmt(t.notifications.bookingExpiredHallBody, vars),
        payload: { bookingId: id, href: hallBookingPath(b.code) },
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
      // A reschedule still pending when the event passes is void: free its held slot.
      await tx.calendarSlot.deleteMany({ where: { bookingId: id, state: "PENDING" } });
      await tx.rescheduleRequest.updateMany({
        where: { bookingId: id, status: "PENDING" },
        data: { status: "CANCELLED", decidedAt: now },
      });
      await writeAudit(tx, {
        actorId: null,
        action: "BOOKING_COMPLETED",
        entityType: "Booking",
        entityId: id,
        before: { status: b.status },
        after: { status: next },
      });
      // S-03: ask the customer to rate the hall.
      await requestReview(tx, b);
      completed++;
    });
  }

  // C-15: reschedule requests the hall did not answer in time.
  let reschedulesExpired = 0;
  for (const r of reschedulesDue) {
    await prisma.$transaction(async (tx) => {
      const b = await lockBooking(tx, r.bookingId);
      const req = await tx.rescheduleRequest.findUniqueOrThrow({ where: { id: r.id } });
      if (req.status !== "PENDING" || req.deadline > now) return;
      await tx.rescheduleRequest.update({
        where: { id: req.id },
        data: { status: "EXPIRED", decidedAt: now },
      });
      await tx.calendarSlot.deleteMany({
        where: {
          hallId: b.hallId,
          date: req.toDate,
          period: req.toPeriod,
          bookingId: b.id,
          state: "PENDING",
        },
      });
      await writeAudit(tx, {
        actorId: null,
        action: "RESCHEDULE_EXPIRED",
        entityType: "Booking",
        entityId: b.id,
        after: { requestId: req.id },
      });
      const vars = describeBooking(b, settings);
      await notify(tx, {
        userIds: [b.customerId, b.hall.managerId],
        type: "RESCHEDULE_EXPIRED",
        title: t.notifications.rescheduleExpiredTitle,
        body: fmt(t.notifications.rescheduleExpiredBody, vars),
        payload: { bookingId: b.id, href: bookingPath(b.code) },
      });
      reschedulesExpired++;
    });
  }

  return { expired, rejected, completed, reschedulesExpired };
}

/** Days from today (platform time zone) to an event date; for display. */
export function daysUntil(date: Date, settings: Pick<Settings, "timezone">, now = new Date()) {
  return daysBetween(todayIn(settings.timezone, now), toIsoDate(date));
}
