import "server-only";
import type { Role, UserStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { writeAudit } from "@/server/audit";

/**
 * Personal data rights (Phase 9, SPEC §8 Privacy): a user downloads
 * everything the platform holds about them, and a customer closes their
 * account. Closing removes personal data (name, email, phone, password,
 * preferences, favourites, notifications) but keeps bookings, payments,
 * reviews and the audit trail, which the platform must retain for its money
 * trail; those rows then point to an anonymous account.
 */
export type PrivacyActor = { id: string; role: Role; status: UserStatus };

export class PrivacyError extends Error {
  constructor(
    public code:
      "forbidden" | "accountDeletionRole" | "accountHasActiveBookings" | "confirmPhraseMismatch",
  ) {
    super(code);
  }
}

/** What the user types to confirm, so a stray click never closes an account. */
export const DELETE_CONFIRM_PHRASE = "احذف حسابي";
export const DELETED_USER_NAME = "حساب محذوف";

const ACTIVE_STATUSES = ["AWAITING_PAYMENT", "AWAITING_HALL_CONFIRMATION", "CONFIRMED"] as const;

export async function exportMyData(actor: PrivacyActor) {
  if (actor.status !== "ACTIVE") throw new PrivacyError("forbidden");
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: actor.id },
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      role: true,
      status: true,
      phoneVerifiedAt: true,
      notificationPrefs: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  const [bookings, reviews, favourites, notifications, messages, disputes, halls] =
    await Promise.all([
      prisma.booking.findMany({
        where: { customerId: actor.id },
        orderBy: { createdAt: "asc" },
        include: {
          hall: { select: { name: true, slug: true } },
          services: { select: { quantity: true, unitPrice: true, lineTotal: true } },
          transactions: {
            select: {
              type: true,
              amount: true,
              currency: true,
              method: true,
              status: true,
              createdAt: true,
            },
          },
        },
      }),
      prisma.review.findMany({
        where: { customerId: actor.id },
        select: {
          bookingId: true,
          rating: true,
          subRatings: true,
          comment: true,
          hallReply: true,
          status: true,
          createdAt: true,
        },
      }),
      prisma.favourite.findMany({
        where: { userId: actor.id },
        select: { createdAt: true, hall: { select: { name: true, slug: true } } },
      }),
      prisma.notification.findMany({
        where: { userId: actor.id, channel: "IN_APP" },
        orderBy: { createdAt: "asc" },
        select: { type: true, title: true, body: true, createdAt: true, readAt: true },
      }),
      prisma.bookingMessage.findMany({
        where: { senderId: actor.id },
        orderBy: { createdAt: "asc" },
        select: { bookingId: true, body: true, createdAt: true },
      }),
      prisma.dispute.findMany({
        where: { openedById: actor.id },
        select: { bookingId: true, reason: true, status: true, createdAt: true },
      }),
      prisma.hall.findMany({
        where: { managerId: actor.id },
        select: { name: true, slug: true, city: true, area: true, status: true, createdAt: true },
      }),
    ]);
  return {
    exportedAt: new Date().toISOString(),
    note: "Amounts are in minor units (halalas).",
    user,
    bookings,
    reviews,
    favourites,
    notifications,
    messages,
    disputes,
    halls,
  };
}

export async function deleteMyAccount(actor: PrivacyActor, confirmPhrase: unknown) {
  if (actor.status !== "ACTIVE") throw new PrivacyError("forbidden");
  // Hall accounts own halls, staff links and payouts: support closes them by hand.
  if (actor.role !== "CUSTOMER") throw new PrivacyError("accountDeletionRole");
  if (typeof confirmPhrase !== "string" || confirmPhrase.trim() !== DELETE_CONFIRM_PHRASE)
    throw new PrivacyError("confirmPhraseMismatch");

  await prisma.$transaction(async (tx) => {
    const [active, openDisputes] = await Promise.all([
      tx.booking.count({ where: { customerId: actor.id, status: { in: [...ACTIVE_STATUSES] } } }),
      tx.dispute.count({ where: { status: "OPEN", booking: { customerId: actor.id } } }),
    ]);
    if (active > 0 || openDisputes > 0) throw new PrivacyError("accountHasActiveBookings");

    const before = await tx.user.findUniqueOrThrow({
      where: { id: actor.id },
      select: { phone: true },
    });
    await tx.favourite.deleteMany({ where: { userId: actor.id } });
    await tx.notification.deleteMany({ where: { userId: actor.id } });
    if (before.phone) await tx.otpCode.deleteMany({ where: { phone: before.phone } });
    await tx.user.update({
      where: { id: actor.id },
      data: {
        name: DELETED_USER_NAME,
        email: null,
        phone: null,
        passwordHash: null,
        phoneVerifiedAt: null,
        notificationPrefs: {},
        status: "DELETED",
        deletedAt: new Date(),
      },
    });
    // The log records that it happened, never the removed data.
    await writeAudit(tx, {
      actorId: actor.id,
      action: "ACCOUNT_DELETED",
      entityType: "User",
      entityId: actor.id,
    });
  });
}
