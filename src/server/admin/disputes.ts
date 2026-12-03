import "server-only";
import type { DisputeStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fmt, t } from "@/lib/i18n";
import { canOpenDispute, disputeActionsFor } from "@/lib/admin/disputes";
import { openDisputeSchema, resolveDisputeSchema } from "@/lib/validation/admin";
import { writeAudit } from "@/server/audit";
import { activeAdminIds, notify } from "@/server/notifications/notify";
import {
  BookingError,
  cancelLocked,
  confirmLocked,
  lockBooking,
  type Actor,
  type BookingSettings,
} from "@/server/bookings/service";
import { nextBookingStatus } from "@/lib/bookings/state-machine";
import { bookingFinance, type FinanceTxn } from "@/lib/hall-dashboard/finance";
import type { Settings } from "@/server/settings/defaults";
import { AdminError, assertAdmin, parseOrThrow, type AdminActor } from "./errors";
import { issueExtraRefundLocked } from "./finance";

/**
 * A-07: disputes between a customer and a hall. The booking's customer or
 * the hall's manager opens one on a paid booking; while it is open the
 * hall's payout is held. The admin resolves it with a note and at most one
 * action inside the booking state machine: nothing, a refund out of what
 * the platform holds, a platform cancellation (100% refund), or confirming
 * a request the hall has not answered.
 */
type Timing = Pick<Settings, "payoutTiming">;

/** Customers (own booking) and managers (own hall) may open a dispute. */
export async function openDispute(actor: Actor, input: unknown) {
  if (actor.status !== "ACTIVE") throw new AdminError("forbidden");
  const { bookingId, reason } = parseOrThrow(openDisputeSchema, input);
  return prisma.$transaction(async (tx) => {
    const booking = await lockBooking(tx, bookingId).catch((e) => {
      if (e instanceof BookingError) throw new AdminError("notFound");
      throw e;
    });
    const mine =
      (actor.role === "CUSTOMER" && booking.customerId === actor.id) ||
      (actor.role === "HALL_MANAGER" && booking.hall.managerId === actor.id);
    if (!mine) throw new AdminError("notFound");
    const [paid, open] = await Promise.all([
      tx.transaction.count({
        where: { bookingId, type: "DEPOSIT", status: "SUCCEEDED" },
      }),
      tx.dispute.count({ where: { bookingId, status: "OPEN" } }),
    ]);
    if (!canOpenDispute({ status: booking.status, paid: paid > 0, hasOpenDispute: open > 0 }))
      throw new AdminError("notDisputable");
    const dispute = await tx.dispute.create({
      data: { bookingId, openedById: actor.id, reason },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "DISPUTE_OPENED",
      entityType: "Dispute",
      entityId: dispute.id,
      after: { bookingId, reason, by: actor.role },
    });
    const other = actor.role === "CUSTOMER" ? booking.hall.managerId : booking.customerId;
    await notify(tx, {
      userIds: await activeAdminIds(tx),
      type: "DISPUTE_OPENED",
      title: t.notifications.disputeOpenedAdminTitle,
      body: fmt(t.notifications.disputeOpenedBody, { code: booking.code, hall: booking.hall.name }),
      payload: { disputeId: dispute.id, href: `/admin/disputes/${dispute.id}` },
    });
    await notify(tx, {
      userIds: [other],
      type: "DISPUTE_OPENED",
      title: t.notifications.disputeOpenedTitle,
      body: fmt(t.notifications.disputeOpenedBody, { code: booking.code, hall: booking.hall.name }),
      payload: { bookingId },
    });
    return dispute;
  });
}

export async function listDisputes(actor: AdminActor, status: DisputeStatus) {
  assertAdmin(actor);
  return prisma.dispute.findMany({
    where: { status },
    orderBy: { createdAt: status === "OPEN" ? "asc" : "desc" },
    take: 200,
    include: {
      openedBy: { select: { name: true, role: true } },
      booking: {
        select: { code: true, status: true, date: true, hall: { select: { name: true } } },
      },
    },
  });
}

export async function getDispute(actor: AdminActor, id: string, settings: Timing) {
  assertAdmin(actor);
  const dispute = await prisma.dispute.findUnique({
    where: { id },
    include: {
      openedBy: { select: { name: true, role: true } },
      resolvedBy: { select: { name: true } },
      booking: {
        select: {
          id: true,
          code: true,
          status: true,
          date: true,
          period: true,
          total: true,
          depositAmount: true,
          balanceAmount: true,
          balancePaidAt: true,
          commissionPercent: true,
          currency: true,
          rejectionReason: true,
          customer: { select: { name: true } },
          hall: { select: { name: true } },
          transactions: { select: { type: true, status: true, amount: true } },
        },
      },
    },
  });
  if (!dispute) return null;
  const finance = bookingFinance(
    dispute.booking,
    dispute.booking.transactions as FinanceTxn[],
    settings.payoutTiming,
  );
  const actions =
    dispute.status === "OPEN"
      ? disputeActionsFor({
          status: dispute.booking.status,
          heldByPlatform: finance.heldByPlatform,
        })
      : [];
  return { dispute, finance, actions };
}

export async function resolveDispute(
  actor: AdminActor,
  input: unknown,
  settings: BookingSettings & Timing,
  now: Date = new Date(),
) {
  assertAdmin(actor);
  const { disputeId, action, resolution, amount } = parseOrThrow(resolveDisputeSchema, input);
  const found = await prisma.dispute.findUnique({
    where: { id: disputeId },
    select: { bookingId: true },
  });
  if (!found) throw new AdminError("notFound");

  return prisma.$transaction(async (tx) => {
    const booking = await lockBooking(tx, found.bookingId);
    const dispute = await tx.dispute.findUniqueOrThrow({ where: { id: disputeId } });
    if (dispute.status !== "OPEN") throw new AdminError("disputeResolved");
    const txns = await tx.transaction.findMany({
      where: { bookingId: booking.id },
      select: { type: true, status: true, amount: true },
    });
    const finance = bookingFinance(booking, txns, settings.payoutTiming);
    const allowed = disputeActionsFor({
      status: booking.status,
      heldByPlatform: finance.heldByPlatform,
    });
    if (!allowed.includes(action)) throw new AdminError("actionNotAllowed");

    let refunded: number | null = null;
    if (action === "REFUND") {
      await issueExtraRefundLocked(tx, actor, booking.id, amount!, resolution, settings);
      refunded = amount!;
    } else if (action === "CANCEL_BOOKING") {
      const quote = await cancelLocked(tx, booking, actor, settings, now, resolution);
      refunded = quote.refundAmount;
    } else if (action === "CONFIRM_BOOKING") {
      const next = nextBookingStatus(booking.status, "HALL_CONFIRM");
      if (!next || (booking.confirmDeadline && booking.confirmDeadline <= now))
        throw new AdminError("actionNotAllowed");
      await confirmLocked(
        tx,
        booking,
        next,
        { actorId: actor.id, byPlatform: true },
        settings,
        now,
      );
    }

    await tx.dispute.update({
      where: { id: dispute.id },
      data: {
        status: "RESOLVED",
        resolution,
        action,
        refundAmount: refunded,
        resolvedById: actor.id,
        resolvedAt: now,
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "DISPUTE_RESOLVED",
      entityType: "Dispute",
      entityId: dispute.id,
      before: { status: "OPEN" },
      after: {
        status: "RESOLVED",
        action,
        resolution,
        refundAmount: refunded,
        bookingId: booking.id,
      },
    });
    await notify(tx, {
      userIds: [booking.customerId, booking.hall.managerId],
      type: "DISPUTE_RESOLVED",
      title: t.notifications.disputeResolvedTitle,
      body: fmt(t.notifications.disputeResolvedBody, { code: booking.code, resolution }),
      payload: { bookingId: booking.id },
    });
  });
}

/** For the booking pages of customers and managers: can they open one, and is one open? */
export async function disputeStateFor(
  bookingId: string,
  status: Parameters<typeof canOpenDispute>[0]["status"],
) {
  const [paid, open, latest] = await Promise.all([
    prisma.transaction.count({ where: { bookingId, type: "DEPOSIT", status: "SUCCEEDED" } }),
    prisma.dispute.count({ where: { bookingId, status: "OPEN" } }),
    prisma.dispute.findFirst({
      where: { bookingId },
      orderBy: { createdAt: "desc" },
      select: { status: true, resolution: true, createdAt: true },
    }),
  ]);
  return {
    canOpen: canOpenDispute({ status, paid: paid > 0, hasOpenDispute: open > 0 }),
    latest,
  };
}
