import "server-only";
import { prisma } from "@/lib/prisma";
import { fmt, t } from "@/lib/i18n";
import { reviewReceiptSchema } from "@/lib/validation/admin";
import { writeAudit } from "@/server/audit";
import { notify } from "@/server/notifications/notify";
import {
  applySucceededDeposit,
  lockBooking,
  PENDING_BANK_DEPOSIT,
  type BookingSettings,
} from "@/server/bookings/service";
import { AdminError, assertAdmin, parseOrThrow, type AdminActor } from "./errors";

/**
 * A-03: bank-transfer deposits. The customer uploads a receipt (C-08,
 * submitBankReceipt); the admin checks the money arrived in the platform
 * account and verifies it (the booking then waits for the hall, exactly as
 * after a gateway payment) or rejects it with a note (the hold runs on to
 * its original deadline, so the customer can upload again or pay online).
 */
export function listPendingReceipts() {
  return prisma.transaction.findMany({
    where: PENDING_BANK_DEPOSIT,
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      amount: true,
      currency: true,
      createdAt: true,
      booking: {
        select: {
          id: true,
          code: true,
          status: true,
          date: true,
          period: true,
          expiresAt: true,
          customer: { select: { name: true } },
          hall: { select: { name: true } },
        },
      },
    },
  });
}

export async function reviewBankReceipt(
  actor: AdminActor,
  input: unknown,
  settings: BookingSettings,
  now: Date = new Date(),
) {
  assertAdmin(actor);
  const { transactionId, approve, note } = parseOrThrow(reviewReceiptSchema, input);
  const found = await prisma.transaction.findUnique({
    where: { id: transactionId },
    select: { bookingId: true, type: true, method: true },
  });
  if (!found?.bookingId || found.type !== "DEPOSIT" || found.method !== "BANK_TRANSFER")
    throw new AdminError("notFound");
  const bookingId = found.bookingId;

  return prisma.$transaction(async (tx) => {
    const booking = await lockBooking(tx, bookingId);
    const deposit = await tx.transaction.findUniqueOrThrow({ where: { id: transactionId } });
    if (deposit.status !== "PENDING") throw new AdminError("receiptAlreadyReviewed");

    if (!approve) {
      await tx.transaction.update({ where: { id: deposit.id }, data: { status: "FAILED" } });
      await writeAudit(tx, {
        actorId: actor.id,
        action: "BANK_RECEIPT_REJECTED",
        entityType: "Booking",
        entityId: booking.id,
        before: { transactionId: deposit.id, status: "PENDING" },
        after: { transactionId: deposit.id, status: "FAILED", note },
      });
      await notify(tx, {
        userIds: [booking.customerId],
        type: "BANK_RECEIPT_REJECTED",
        title: t.notifications.receiptRejectedTitle,
        body: fmt(t.notifications.receiptRejectedBody, { code: booking.code, note }),
        payload: { bookingId: booking.id, href: `/account/bookings/${booking.code}` },
      });
      return { outcome: "rejected" as const, code: booking.code };
    }

    await tx.transaction.update({ where: { id: deposit.id }, data: { status: "SUCCEEDED" } });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "BANK_RECEIPT_VERIFIED",
      entityType: "Booking",
      entityId: booking.id,
      before: { transactionId: deposit.id, status: "PENDING" },
      after: { transactionId: deposit.id, status: "SUCCEEDED", amount: deposit.amount, note },
    });
    const outcome = await applySucceededDeposit(tx, booking, deposit, actor.id, settings, now);
    return { outcome, code: booking.code };
  });
}
