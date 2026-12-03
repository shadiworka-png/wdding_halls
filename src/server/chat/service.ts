import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fmt, t } from "@/lib/i18n";
import { toIsoDate, todayIn } from "@/lib/dates";
import { chatState, cleanMessage, maskContactDetails, mustMaskContacts } from "@/lib/chat/rules";
import { reviewerDisplayName } from "@/lib/reviews/rules";
import { hallAccessFor, can } from "@/lib/hall-dashboard/permissions";
import { messageSchema } from "@/lib/validation/engagement";
import { hallStaffIds, notify } from "@/server/notifications/notify";
import type { Settings } from "@/server/settings/defaults";
import {
  EngagementError,
  assertActive,
  parseOrThrow,
  type EngagementActor as Actor,
} from "@/server/engagement/errors";

/**
 * Booking chat (C-14). One thread per booking between its customer and the
 * hall (manager and assigned staff). Admins read it for disputes. Rules are
 * in lib/chat/rules.ts; access is re-checked here on every call.
 */
export type ChatSettings = Pick<
  Settings,
  "timezone" | "chatDaysAfterEvent" | "chatMaxMessagesPerHour"
>;

export type ChatRole = "CUSTOMER" | "HALL" | "ADMIN";

const HOUR = 3_600_000;

async function loadChat(actor: Actor, bookingId: string) {
  assertActive(actor);
  const booking = await prisma.booking.findUnique({
    where: { id: bookingId },
    select: {
      id: true,
      code: true,
      status: true,
      date: true,
      customerId: true,
      hallId: true,
      customer: { select: { name: true } },
      hall: {
        select: {
          name: true,
          managerId: true,
          staff: { where: { userId: actor.id }, select: { userId: true, canBlockDates: true } },
        },
      },
    },
  });
  if (!booking) throw new EngagementError("notFound");
  let role: ChatRole | null = null;
  if (actor.role === "CUSTOMER" && booking.customerId === actor.id) role = "CUSTOMER";
  else if (actor.role === "ADMIN") role = "ADMIN";
  else {
    const access = hallAccessFor(actor, booking.hall, booking.hall.staff[0]);
    if (can(access, "viewBookings")) role = "HALL";
  }
  if (!role) throw new EngagementError("notFound");
  return { booking, role };
}

/** Marks the NEW_MESSAGE bell items about this booking read for this user. */
async function clearMessageBell(userId: string, bookingId: string, now: Date) {
  await prisma.notification.updateMany({
    where: {
      userId,
      channel: "IN_APP",
      type: "NEW_MESSAGE",
      readAt: null,
      payload: { path: ["bookingId"], equals: bookingId },
    },
    data: { readAt: now },
  });
}

/**
 * The thread as this user may see it. Opening it marks the other side's
 * messages (and the matching bell items) read. Contact details are masked
 * until the booking is confirmed.
 */
export async function getChat(
  actor: Actor,
  bookingId: string,
  settings: ChatSettings,
  now: Date = new Date(),
) {
  const { booking, role } = await loadChat(actor, bookingId);
  if (role !== "ADMIN") {
    const otherSide = role === "CUSTOMER" ? "HALL" : "CUSTOMER";
    await prisma.bookingMessage.updateMany({
      where: { bookingId, side: otherSide, readAt: null },
      data: { readAt: now },
    });
    await clearMessageBell(actor.id, bookingId, now);
  }
  const messages = await prisma.bookingMessage.findMany({
    where: { bookingId },
    orderBy: { createdAt: "asc" },
    take: 500,
    select: { id: true, side: true, body: true, createdAt: true, readAt: true, senderId: true },
  });
  const mask = mustMaskContacts(booking.status);
  const state = chatState({
    status: booking.status,
    eventDate: toIsoDate(booking.date),
    today: todayIn(settings.timezone, now),
    daysAfterEvent: settings.chatDaysAfterEvent,
  });
  return {
    role,
    state: role === "ADMIN" ? ("readOnly" as const) : state,
    masked: mask,
    hallName: booking.hall.name,
    customerName: reviewerDisplayName(booking.customer.name),
    messages: messages.map((m) => ({
      ...m,
      body: mask ? maskContactDetails(m.body) : m.body,
      mine: m.senderId === actor.id,
    })),
  };
}

export type ChatView = Awaited<ReturnType<typeof getChat>>;

/** C-14: sends one message. The other side gets one bell item until they open the chat. */
export async function sendMessage(
  actor: Actor,
  input: unknown,
  settings: ChatSettings,
  now: Date = new Date(),
) {
  const data = parseOrThrow(messageSchema, input);
  const body = cleanMessage(data.body);
  if (!body) throw new EngagementError("validation", { body: "required" });
  const { booking, role } = await loadChat(actor, data.bookingId);
  if (role === "ADMIN") throw new EngagementError("forbidden");
  const state = chatState({
    status: booking.status,
    eventDate: toIsoDate(booking.date),
    today: todayIn(settings.timezone, now),
    daysAfterEvent: settings.chatDaysAfterEvent,
  });
  if (state !== "open") throw new EngagementError("chatClosed");

  return prisma.$transaction(async (tx) => {
    // Serialise one sender's messages on one booking for the rate limit.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`chat:${booking.id}:${actor.id}`}))`;
    const recent = await tx.bookingMessage.count({
      where: {
        bookingId: booking.id,
        senderId: actor.id,
        createdAt: { gt: new Date(now.getTime() - HOUR) },
      },
    });
    if (recent >= settings.chatMaxMessagesPerHour) throw new EngagementError("tooManyMessages");
    const message = await tx.bookingMessage.create({
      data: { bookingId: booking.id, senderId: actor.id, side: role, body, createdAt: now },
    });

    const recipients =
      role === "CUSTOMER"
        ? [booking.hall.managerId, ...(await hallStaffIds(tx, booking.hallId))]
        : [booking.customerId];
    // One unread bell item per booking is enough: skip people who already have one.
    const waiting = await tx.notification.findMany({
      where: {
        userId: { in: recipients },
        channel: "IN_APP",
        type: "NEW_MESSAGE",
        readAt: null,
        payload: { path: ["bookingId"], equals: booking.id },
      },
      select: { userId: true },
    });
    const skip = new Set(waiting.map((w) => w.userId));
    const to = recipients.filter((id) => !skip.has(id));
    if (to.length > 0)
      await notify(tx, {
        userIds: to,
        type: "NEW_MESSAGE",
        title: t.notifications.newMessageTitle,
        body: fmt(
          role === "CUSTOMER"
            ? t.notifications.newMessageFromCustomerBody
            : t.notifications.newMessageFromHallBody,
          { code: booking.code, hall: booking.hall.name },
        ),
        payload: {
          bookingId: booking.id,
          href:
            role === "CUSTOMER"
              ? `/hall-dashboard/bookings/${booking.code}#chat`
              : `/account/bookings/${booking.code}#chat`,
        } satisfies Prisma.InputJsonValue,
      });
    return message;
  });
}

/** Unread messages from the other side, per booking, for lists. */
export async function unreadByBooking(bookingIds: string[], side: "CUSTOMER" | "HALL") {
  if (bookingIds.length === 0) return new Map<string, number>();
  const rows = await prisma.bookingMessage.groupBy({
    by: ["bookingId"],
    where: { bookingId: { in: bookingIds }, side, readAt: null },
    _count: { _all: true },
  });
  return new Map(rows.map((r) => [r.bookingId, r._count._all]));
}
