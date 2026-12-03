/**
 * Phase 8 rules against a real database, through the same service functions
 * the server actions call:
 *  - reviews: completed bookings only, once, within the window; hall replies
 *    once; reports; admin hides / restores (audited); rating recomputed;
 *    review request after the event (S-03);
 *  - hall photo moderation (A-08);
 *  - favourites (C-11);
 *  - booking chat (C-14): access, masking before confirmation, one bell item,
 *    rate limit, closed bookings;
 *  - reschedule (C-15): held slot, approve / decline / withdraw / expiry,
 *    one free move, ≥30 days ahead, cancellation clears it.
 * Run with: npm run test:db
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { DEFAULT_SETTINGS } from "@/server/settings/defaults";
import { addDays, parseIsoDate, toIsoDate, todayIn } from "@/lib/dates";
import {
  BookingError,
  cancelBooking,
  completeDepositPayment,
  confirmBooking,
  createBooking,
  runBookingTimeouts,
  startDepositPayment,
  type Actor,
} from "@/server/bookings/service";
import {
  flagReview,
  moderateHallPhoto,
  moderateReview,
  replyToReview,
  submitReview,
} from "@/server/reviews/service";
import { getHallReviews } from "@/server/reviews/queries";
import { favouriteHallIds, listFavourites, setFavourite } from "@/server/favourites/service";
import { getChat, sendMessage } from "@/server/chat/service";
import {
  decideReschedule,
  requestReschedule,
  withdrawReschedule,
} from "@/server/bookings/reschedule";
import { getPublicHall } from "@/server/halls/queries";
import { EngagementError } from "@/server/engagement/errors";
import { MockPaymentProvider, setPaymentProviderForTests } from "@/server/providers/payment";
import { getStorage } from "@/server/storage";
import { purgeTestAuditRows } from "./audit-cleanup";

const prisma = new PrismaClient();
const settings = { ...DEFAULT_SETTINGS };
const DAY = 86_400_000;
const today = todayIn(settings.timezone);
const suffix = String(Date.now()).slice(-7);

let admin: Actor;
let manager: Actor;
let otherManager: Actor;
let staff: Actor;
let customer: Actor;
let otherCustomer: Actor;
let hallId = "";
let hallSlug = "";
let otherHallId = "";
const userIds: string[] = [];
let n = 0;
let dayOffset = 60;
const nextDate = () => addDays(today, dayOffset++);

async function mkUser(role: Actor["role"]): Promise<Actor> {
  const i = n++;
  const u = await prisma.user.create({
    data: {
      name: `مستخدم اختبار ${i} Engage`,
      email: `eng-${role.toLowerCase()}-${i}-${suffix}@munasaba.test`,
      phone: `+9665${suffix}${String(i).padStart(2, "0")}`,
      role,
    },
  });
  userIds.push(u.id);
  return { id: u.id, role: u.role, status: u.status };
}

async function expectCode(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toSatisfy(
    (e) => (e instanceof EngagementError || e instanceof BookingError) && e.code === code,
  );
}

const request = (c: Actor, date: string, period = "EVENING", now?: Date) =>
  createBooking(c, { hallId, date, period, guests: 100 }, settings, now);

async function confirmed(c: Actor, date: string, now?: Date, period = "EVENING") {
  const b = await request(c, date, period, now);
  const { paymentId } = await startDepositPayment(c, b.id, settings, now);
  await completeDepositPayment(paymentId, "SUCCEEDED", settings, now);
  await confirmBooking(manager, b.id, settings, now);
  return prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
}

/** A booking whose event took place `daysAgo` days ago, completed by the timeout job. */
async function completed(c: Actor, daysAgo: number) {
  const past = new Date(Date.now() - (daysAgo + 10) * DAY);
  const date = addDays(today, -daysAgo);
  const b = await confirmed(c, date, past);
  await runBookingTimeouts(settings, new Date(), { bookingId: b.id });
  return prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
}

const subs = { cleanliness: 5, service: 4, value: 4, location: 5 };
const bell = (userId: string, type: string) =>
  prisma.notification.findMany({ where: { userId, type, channel: "IN_APP" } });

// Smallest valid PNG (1×1).
const PNG = Uint8Array.from(
  Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
    "base64",
  ),
);

beforeAll(async () => {
  setPaymentProviderForTests(new MockPaymentProvider());
  admin = await mkUser("ADMIN");
  manager = await mkUser("HALL_MANAGER");
  otherManager = await mkUser("HALL_MANAGER");
  staff = await mkUser("HALL_STAFF");
  customer = await mkUser("CUSTOMER");
  otherCustomer = await mkUser("CUSTOMER");
  const mkHall = (managerId: string, slug: string, status: "APPROVED" | "SUSPENDED") =>
    prisma.hall.create({
      data: {
        managerId,
        name: `قاعة اختبار ${slug}`,
        slug,
        city: "الرياض",
        area: "الملقا",
        capacityMin: 50,
        capacityMax: 300,
        type: "MIXED",
        description: "قاعة وهمية لاختبارات المرحلة الثامنة.",
        status,
        pricing: {
          create: (["MORNING", "EVENING", "FULL_DAY"] as const).flatMap((period) =>
            (["WEEKDAY", "WEEKEND"] as const).map((dayType) => ({
              period,
              dayType,
              price: 1_000_000,
            })),
          ),
        },
        photos: { create: [{ url: "/files/public/x.webp", order: 0 }] },
      },
    });
  const h = await mkHall(manager.id, `eng-${suffix}`, "APPROVED");
  hallId = h.id;
  hallSlug = h.slug;
  otherHallId = (await mkHall(otherManager.id, `eng-off-${suffix}`, "SUSPENDED")).id;
  await prisma.hallStaff.create({ data: { hallId, userId: staff.id } });
});

afterAll(async () => {
  setPaymentProviderForTests(null);
  const hallIds = [hallId, otherHallId];
  const bookings = await prisma.booking.findMany({
    where: { hallId: { in: hallIds } },
    select: { id: true },
  });
  const ids = bookings.map((b) => b.id);
  const reviews = await prisma.review.findMany({ where: { hallId: { in: hallIds } } });
  for (const r of reviews) for (const k of r.photos) await getStorage().delete(k);
  await purgeTestAuditRows(prisma, {
    OR: [
      { entityId: { in: [...ids, ...hallIds, ...reviews.map((r) => r.id)] } },
      { actorId: { in: userIds } },
    ],
  });
  await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.review.deleteMany({ where: { hallId: { in: hallIds } } });
  await prisma.bookingMessage.deleteMany({ where: { bookingId: { in: ids } } });
  await prisma.rescheduleRequest.deleteMany({ where: { bookingId: { in: ids } } });
  await prisma.transaction.deleteMany({ where: { bookingId: { in: ids } } });
  await prisma.calendarSlot.deleteMany({ where: { hallId: { in: hallIds } } });
  await prisma.booking.deleteMany({ where: { id: { in: ids } } });
  await prisma.favourite.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.hall.deleteMany({ where: { id: { in: hallIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

// ─── Reviews ─────────────────────────────────────────────────────────────

describe("reviews (C-12, H-11, A-08)", () => {
  it("after the event the customer is asked to review (S-03)", async () => {
    const b = await completed(customer, 3);
    expect(b.status).toBe("COMPLETED");
    const asks = (await bell(customer.id, "REVIEW_REQUEST")).filter(
      (x) => (x.payload as { bookingId?: string }).bookingId === b.id,
    );
    expect(asks).toHaveLength(1);
  });

  it("only a completed booking's own customer reviews it, once, within the window", async () => {
    const future = await confirmed(customer, nextDate());
    await expectCode(
      submitReview(customer, { bookingId: future.id, rating: 5, subRatings: subs }, [], settings),
      "notCompleted",
    );
    const b = await completed(customer, 5);
    await expectCode(
      submitReview(otherCustomer, { bookingId: b.id, rating: 5, subRatings: subs }, [], settings),
      "notFound",
    );
    await expectCode(
      submitReview(manager, { bookingId: b.id, rating: 5, subRatings: subs }, [], settings),
      "forbidden",
    );
    const review = await submitReview(
      customer,
      { bookingId: b.id, rating: 4, subRatings: subs, comment: "قاعة رائعة وخدمة ممتازة." },
      [{ bytes: PNG, name: "p.png" }],
      settings,
    );
    expect(review.photos).toHaveLength(1);
    expect(review.photos[0]).toMatch(/^private\/reviews\//);
    expect(await getStorage().get(review.photos[0]!)).not.toBeNull();
    await expectCode(
      submitReview(customer, { bookingId: b.id, rating: 5, subRatings: subs }, [], settings),
      "alreadyReviewed",
    );
    expect(await bell(manager.id, "NEW_REVIEW")).toHaveLength(1);

    const old = await completed(customer, settings.reviewWindowDays + 1);
    await expectCode(
      submitReview(customer, { bookingId: old.id, rating: 5, subRatings: subs }, [], settings),
      "reviewWindowClosed",
    );
  });

  it("refuses photos that are not images, and too many photos", async () => {
    const b = await completed(otherCustomer, 2);
    await expectCode(
      submitReview(
        otherCustomer,
        { bookingId: b.id, rating: 5, subRatings: subs },
        [{ bytes: new TextEncoder().encode("%PDF-1.4 x"), name: "x.pdf" }],
        settings,
      ),
      "fileType",
    );
    await expectCode(
      submitReview(
        otherCustomer,
        { bookingId: b.id, rating: 5, subRatings: subs },
        Array.from({ length: settings.reviewMaxPhotos + 1 }, () => ({ bytes: PNG, name: "p.png" })),
        settings,
      ),
      "tooManyPhotos",
    );
    // Nothing was saved: the customer can still review.
    await submitReview(
      otherCustomer,
      { bookingId: b.id, rating: 2, subRatings: subs },
      [],
      settings,
    );
  });

  it("the hall rating is the average of public reviews; hiding recomputes it (audited)", async () => {
    let hall = await prisma.hall.findUniqueOrThrow({ where: { id: hallId } });
    expect(hall.ratingCount).toBe(2);
    expect(hall.ratingAvg).toBe(3); // (4 + 2) / 2
    const low = await prisma.review.findFirstOrThrow({ where: { hallId, rating: 2 } });

    // Only the hall's manager may report; staff and other managers may not.
    await expectCode(
      flagReview(staff, { reviewId: low.id, reason: "تقييم غير صحيح" }),
      "forbidden",
    );
    await expectCode(
      flagReview(otherManager, { reviewId: low.id, reason: "تقييم غير صحيح" }),
      "notFound",
    );
    await flagReview(manager, { reviewId: low.id, reason: "تقييم غير صحيح" });
    // A report alone does not hide the review.
    hall = await prisma.hall.findUniqueOrThrow({ where: { id: hallId } });
    expect(hall.ratingCount).toBe(2);
    expect((await getHallReviews(hallId)).reviews.map((r) => r.id)).toContain(low.id);
    expect((await bell(admin.id, "REVIEW_FLAGGED")).length).toBe(1);

    await expectCode(
      moderateReview(manager, { reviewId: low.id, action: "hide", reason: "مسيء" }),
      "forbidden",
    );
    await moderateReview(admin, { reviewId: low.id, action: "hide", reason: "ألفاظ مسيئة" });
    hall = await prisma.hall.findUniqueOrThrow({ where: { id: hallId } });
    expect(hall.ratingCount).toBe(1);
    expect(hall.ratingAvg).toBe(4);
    expect((await getHallReviews(hallId)).reviews.map((r) => r.id)).not.toContain(low.id);
    const audit = await prisma.auditLog.findFirst({
      where: { entityType: "Review", entityId: low.id, action: "REVIEW_HIDDEN" },
    });
    expect(audit?.actorId).toBe(admin.id);
    expect(await bell(otherCustomer.id, "REVIEW_HIDDEN")).toHaveLength(1);
    expect(await bell(manager.id, "REVIEW_FLAG_DECIDED")).toHaveLength(1);

    await moderateReview(admin, { reviewId: low.id, action: "restore" });
    hall = await prisma.hall.findUniqueOrThrow({ where: { id: hallId } });
    expect(hall.ratingCount).toBe(2);
  });

  it("the hall replies once, publicly; staff cannot", async () => {
    const r = await prisma.review.findFirstOrThrow({ where: { hallId, rating: 4 } });
    await expectCode(replyToReview(staff, { reviewId: r.id, reply: "شكرًا لكم" }), "forbidden");
    await replyToReview(manager, { reviewId: r.id, reply: "شكرًا لكم على ثقتكم" });
    await expectCode(
      replyToReview(manager, { reviewId: r.id, reply: "مرة ثانية" }),
      "alreadyReplied",
    );
    const page = await getHallReviews(hallId);
    expect(page.reviews.find((x) => x.id === r.id)?.hallReply).toBe("شكرًا لكم على ثقتكم");
    expect(page.reviews[0]!.author).not.toContain(" "); // first name only
    expect(await bell(customer.id, "REVIEW_REPLIED")).toHaveLength(1);
  });

  it("dismissing a report keeps the review visible", async () => {
    const r = await prisma.review.findFirstOrThrow({ where: { hallId, rating: 4 } });
    await flagReview(manager, { reviewId: r.id, reason: "أريد حذفه" });
    await expectCode(
      flagReview(manager, { reviewId: r.id, reason: "مرة ثانية" }),
      "alreadyFlagged",
    );
    await moderateReview(admin, { reviewId: r.id, action: "dismissFlag" });
    expect((await prisma.review.findUniqueOrThrow({ where: { id: r.id } })).status).toBe("VISIBLE");
  });
});

describe("hall photo moderation (A-08)", () => {
  it("only an admin hides a photo; hidden photos leave the public page (audited)", async () => {
    const photo = await prisma.hallPhoto.findFirstOrThrow({ where: { hallId } });
    await expectCode(
      moderateHallPhoto(manager, { photoId: photo.id, status: "HIDDEN" }),
      "forbidden",
    );
    await moderateHallPhoto(admin, { photoId: photo.id, status: "HIDDEN" });
    expect((await getPublicHall(hallSlug))!.photos).toHaveLength(0);
    expect(
      await prisma.auditLog.count({ where: { entityId: hallId, action: "HALL_PHOTO_HIDDEN" } }),
    ).toBe(1);
    await moderateHallPhoto(admin, { photoId: photo.id, status: "VISIBLE" });
    expect((await getPublicHall(hallSlug))!.photos).toHaveLength(1);
  });
});

// ─── Favourites ──────────────────────────────────────────────────────────

describe("favourites (C-11)", () => {
  it("customers save and remove public halls only", async () => {
    await setFavourite(customer, { hallId, on: true });
    await setFavourite(customer, { hallId, on: true }); // idempotent
    expect([...(await favouriteHallIds(customer.id))]).toEqual([hallId]);
    expect((await listFavourites(customer.id)).map((h) => h.id)).toEqual([hallId]);
    await expectCode(setFavourite(customer, { hallId: otherHallId, on: true }), "hallNotBookable");
    await expectCode(setFavourite(manager, { hallId, on: true }), "forbidden");
    await setFavourite(customer, { hallId, on: false });
    expect(await listFavourites(customer.id)).toEqual([]);
  });
});

// ─── Chat ────────────────────────────────────────────────────────────────

describe("booking chat (C-14)", () => {
  it("customer and hall talk; contacts are masked until confirmation; one bell item", async () => {
    const b = await request(customer, nextDate());
    await sendMessage(
      customer,
      { bookingId: b.id, body: "هل يمكن زيارة القاعة؟ جوالي 0551234567" },
      settings,
    );
    await sendMessage(customer, { bookingId: b.id, body: "وأيضًا هل المواقف متوفرة؟" }, settings);
    // Manager and staff each got one bell item, not one per message.
    expect(await bell(manager.id, "NEW_MESSAGE")).toHaveLength(1);
    expect(await bell(staff.id, "NEW_MESSAGE")).toHaveLength(1);

    const hallView = await getChat(manager, b.id, settings);
    expect(hallView.role).toBe("HALL");
    expect(hallView.masked).toBe(true);
    expect(hallView.messages[0]!.body).not.toContain("0551234567");
    // Opening the chat marks it read and clears the bell.
    expect((await bell(manager.id, "NEW_MESSAGE")).every((x) => x.readAt)).toBe(true);
    expect(
      await prisma.bookingMessage.count({
        where: { bookingId: b.id, side: "CUSTOMER", readAt: null },
      }),
    ).toBe(0);

    await sendMessage(staff, { bookingId: b.id, body: "أهلًا بك، نعم متاح يوميًا." }, settings);
    expect(await bell(customer.id, "NEW_MESSAGE")).toHaveLength(1);

    await expectCode(getChat(otherCustomer, b.id, settings), "notFound");
    await expectCode(getChat(otherManager, b.id, settings), "notFound");
    await expectCode(sendMessage(admin, { bookingId: b.id, body: "x" }, settings), "forbidden");
    expect((await getChat(admin, b.id, settings)).state).toBe("readOnly");

    // Cancelled: history stays, chat closes.
    await cancelBooking(customer, b.id, settings);
    await expectCode(
      sendMessage(customer, { bookingId: b.id, body: "شكرًا" }, settings),
      "chatClosed",
    );
    expect((await getChat(customer, b.id, settings)).messages).toHaveLength(3);
  });

  it("shows contacts once confirmed", async () => {
    const b = await confirmed(otherCustomer, nextDate());
    await sendMessage(otherCustomer, { bookingId: b.id, body: "جوالي 0551234567" }, settings);
    expect((await getChat(manager, b.id, settings)).messages[0]!.body).toContain("0551234567");
  });

  it("limits messages per hour", async () => {
    const b = await request(otherCustomer, nextDate());
    const limited = { ...settings, chatMaxMessagesPerHour: 2 };
    await sendMessage(otherCustomer, { bookingId: b.id, body: "1" }, limited);
    await sendMessage(otherCustomer, { bookingId: b.id, body: "2" }, limited);
    await expectCode(
      sendMessage(otherCustomer, { bookingId: b.id, body: "3" }, limited),
      "tooManyMessages",
    );
    await cancelBooking(otherCustomer, b.id, settings);
  });
});

// ─── Reschedule ──────────────────────────────────────────────────────────

describe("reschedule (C-15)", () => {
  it("holds the new slot, then moves the booking on approval; one free move only", async () => {
    const b = await confirmed(customer, nextDate());
    const to = nextDate();
    await expectCode(
      requestReschedule(otherCustomer, { bookingId: b.id, date: to, period: "EVENING" }, settings),
      "notFound",
    );
    const r = await requestReschedule(
      customer,
      { bookingId: b.id, date: to, period: "EVENING" },
      settings,
    );
    // The new slot is held: nobody else can request it, and FULL_DAY overlaps it.
    await expectCode(request(otherCustomer, to), "slotUnavailable");
    await expectCode(request(otherCustomer, to, "FULL_DAY"), "slotUnavailable");
    expect(await bell(manager.id, "RESCHEDULE_REQUESTED")).toHaveLength(1);
    await expectCode(
      requestReschedule(
        customer,
        { bookingId: b.id, date: nextDate(), period: "EVENING" },
        settings,
      ),
      "reschedulePending",
    );

    await expectCode(
      decideReschedule(staff, { requestId: r.id, decision: "APPROVE" }, settings),
      "forbidden",
    );
    await expectCode(
      decideReschedule(otherManager, { requestId: r.id, decision: "APPROVE" }, settings),
      "notFound",
    );
    await decideReschedule(manager, { requestId: r.id, decision: "APPROVE" }, settings);

    const moved = await prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(toIsoDate(moved.date)).toBe(to);
    expect(moved.status).toBe("CONFIRMED");
    expect(moved.total).toBe(b.total); // price unchanged
    const slots = await prisma.calendarSlot.findMany({ where: { bookingId: b.id } });
    expect(slots).toHaveLength(1);
    expect(toIsoDate(slots[0]!.date)).toBe(to);
    expect(slots[0]!.state).toBe("BOOKED");
    // The old date is free again.
    const freed = await request(otherCustomer, toIsoDate(b.date));
    await cancelBooking(otherCustomer, freed.id, settings);

    expect(await bell(customer.id, "RESCHEDULE_APPROVED")).toHaveLength(1);
    expect(
      await prisma.auditLog.count({ where: { entityId: b.id, action: "RESCHEDULE_APPROVED" } }),
    ).toBe(1);
    await expectCode(
      requestReschedule(
        customer,
        { bookingId: b.id, date: nextDate(), period: "EVENING" },
        settings,
      ),
      "rescheduleUsed",
    );
  });

  it("can move to the other half of the same day, or to the full day", async () => {
    const date = nextDate();
    const b = await confirmed(otherCustomer, date);
    const r = await requestReschedule(
      otherCustomer,
      { bookingId: b.id, date, period: "FULL_DAY" },
      settings,
    );
    await decideReschedule(manager, { requestId: r.id, decision: "APPROVE" }, settings);
    const moved = await prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(moved.period).toBe("FULL_DAY");
    expect(await prisma.calendarSlot.count({ where: { bookingId: b.id } })).toBe(1);
    await expectCode(request(customer, date, "MORNING"), "slotUnavailable");
  });

  it("decline and withdraw free the held slot and keep the free move", async () => {
    const b = await confirmed(customer, nextDate());
    const to = nextDate();
    const r1 = await requestReschedule(
      customer,
      { bookingId: b.id, date: to, period: "EVENING" },
      settings,
    );
    await expectCode(
      decideReschedule(manager, { requestId: r1.id, decision: "DECLINE" }, settings),
      "validation",
    );
    await decideReschedule(
      manager,
      { requestId: r1.id, decision: "DECLINE", reason: "التاريخ محجوز لمناسبة أخرى" },
      settings,
    );
    expect(await prisma.calendarSlot.count({ where: { bookingId: b.id } })).toBe(1);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).date).toEqual(b.date);
    expect(await bell(customer.id, "RESCHEDULE_DECLINED")).toHaveLength(1);

    const r2 = await requestReschedule(
      customer,
      { bookingId: b.id, date: to, period: "EVENING" },
      settings,
    );
    await withdrawReschedule(customer, { requestId: r2.id });
    expect(await prisma.calendarSlot.count({ where: { bookingId: b.id } })).toBe(1);
    await expectCode(
      decideReschedule(manager, { requestId: r2.id, decision: "APPROVE" }, settings),
      "rescheduleClosed",
    );
  });

  it("expires when the hall does not answer in time", async () => {
    const b = await confirmed(customer, nextDate());
    const r = await requestReschedule(
      customer,
      { bookingId: b.id, date: nextDate(), period: "MORNING" },
      settings,
    );
    const late = new Date(Date.now() + (settings.rescheduleResponseHours + 1) * 3_600_000);
    await expectCode(
      decideReschedule(manager, { requestId: r.id, decision: "APPROVE" }, settings, late),
      "rescheduleClosed",
    );
    const res = await runBookingTimeouts(settings, late, { bookingId: b.id });
    expect(res.reschedulesExpired).toBe(1);
    expect((await prisma.rescheduleRequest.findUniqueOrThrow({ where: { id: r.id } })).status).toBe(
      "EXPIRED",
    );
    expect(await prisma.calendarSlot.count({ where: { bookingId: b.id } })).toBe(1);
  });

  it("refuses taken slots, the same slot, past dates, and requests too close to the event", async () => {
    const b = await confirmed(customer, nextDate());
    const taken = await confirmed(otherCustomer, nextDate());
    await expectCode(
      requestReschedule(
        customer,
        { bookingId: b.id, date: toIsoDate(taken.date), period: "EVENING" },
        settings,
      ),
      "slotUnavailable",
    );
    await expectCode(
      requestReschedule(
        customer,
        { bookingId: b.id, date: toIsoDate(b.date), period: "EVENING" },
        settings,
      ),
      "sameSlot",
    );
    await expectCode(
      requestReschedule(customer, { bookingId: b.id, date: today, period: "EVENING" }, settings),
      "dateOutOfRange",
    );
    const soon = await confirmed(customer, addDays(today, settings.rescheduleMinDaysBefore - 1));
    await expectCode(
      requestReschedule(
        customer,
        { bookingId: soon.id, date: nextDate(), period: "EVENING" },
        settings,
      ),
      "tooLateToReschedule",
    );
    const unpaid = await request(customer, nextDate());
    await expectCode(
      requestReschedule(
        customer,
        { bookingId: unpaid.id, date: nextDate(), period: "EVENING" },
        settings,
      ),
      "notConfirmed",
    );
    await cancelBooking(customer, unpaid.id, settings);
  });

  it("cancelling the booking cancels the request and frees both slots", async () => {
    const b = await confirmed(otherCustomer, nextDate());
    const to = nextDate();
    const r = await requestReschedule(
      otherCustomer,
      { bookingId: b.id, date: to, period: "EVENING" },
      settings,
    );
    await cancelBooking(otherCustomer, b.id, settings);
    expect((await prisma.rescheduleRequest.findUniqueOrThrow({ where: { id: r.id } })).status).toBe(
      "CANCELLED",
    );
    expect(await prisma.calendarSlot.count({ where: { bookingId: b.id } })).toBe(0);
    const again = await request(customer, to);
    expect(again.date).toEqual(parseIsoDate(to));
    await cancelBooking(customer, again.id, settings);
  });

  it("two requests for the same free slot at once: only one holds it", async () => {
    const [a, b] = [
      await confirmed(customer, nextDate()),
      await confirmed(otherCustomer, nextDate()),
    ];
    const to = nextDate();
    const results = await Promise.allSettled([
      requestReschedule(customer, { bookingId: a.id, date: to, period: "EVENING" }, settings),
      requestReschedule(otherCustomer, { bookingId: b.id, date: to, period: "EVENING" }, settings),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const failed = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(failed.reason.code).toBe("slotUnavailable");
  });
});
