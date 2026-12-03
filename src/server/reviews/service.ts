import "server-only";
import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fmt, t } from "@/lib/i18n";
import { toIsoDate, todayIn } from "@/lib/dates";
import { checkUpload } from "@/lib/files";
import { formatNumber } from "@/lib/format";
import {
  PUBLIC_REVIEW_STATUSES,
  reviewEligibility,
  reviewerDisplayName,
} from "@/lib/reviews/rules";
import {
  photoModerationSchema,
  reviewFlagSchema,
  reviewModerationSchema,
  reviewReplySchema,
  reviewSchema,
} from "@/lib/validation/engagement";
import { writeAudit } from "@/server/audit";
import { activeAdminIds, notify } from "@/server/notifications/notify";
import { getStorage } from "@/server/storage";
import type { Settings } from "@/server/settings/defaults";
import {
  EngagementError,
  assertActive,
  parseOrThrow,
  type EngagementActor as Actor,
} from "@/server/engagement/errors";

/**
 * Reviews and ratings (SPEC §5.5, C-12, H-11, A-08). Every rule is checked
 * here, on the server:
 *  - only the customer of a COMPLETED booking reviews it, once, within the
 *    review window (setting);
 *  - only the hall's manager replies, once, and may report a review;
 *  - only an admin hides / restores a review or a hall photo (audited);
 *  - the hall rating is recomputed from the public reviews in the same
 *    transaction as any change.
 * Review photos are PRIVATE files, served by /api/review-photos only while
 * the review is public (or to the author, the hall manager and admins).
 */
type Db = PrismaClient | Prisma.TransactionClient;

export type ReviewSettings = Pick<
  Settings,
  "timezone" | "digits" | "reviewWindowDays" | "reviewMaxPhotos" | "maxPhotoBytes"
>;

const hallReviewsPath = "/hall-dashboard/reviews";
const bookingPath = (code: string) => `/account/bookings/${code}`;

/** Average and count of the public reviews, written to the hall. */
export async function recomputeHallRating(db: Db, hallId: string) {
  const agg = await db.review.aggregate({
    where: { hallId, status: { in: [...PUBLIC_REVIEW_STATUSES] } },
    _avg: { rating: true },
    _count: { _all: true },
  });
  const count = agg._count._all;
  const avg = count > 0 ? Math.round((agg._avg.rating ?? 0) * 100) / 100 : 0;
  await db.hall.update({ where: { id: hallId }, data: { ratingAvg: avg, ratingCount: count } });
  return { avg, count };
}

export type ReviewPhotoFile = { bytes: Uint8Array; name: string };

/** C-12: the customer rates a completed booking (stars, aspects, comment, optional photos). */
export async function submitReview(
  actor: Actor,
  input: unknown,
  photos: ReviewPhotoFile[],
  settings: ReviewSettings,
  now: Date = new Date(),
) {
  assertActive(actor);
  if (actor.role !== "CUSTOMER") throw new EngagementError("forbidden");
  const data = parseOrThrow(reviewSchema, input);
  if (photos.length > settings.reviewMaxPhotos) throw new EngagementError("tooManyPhotos");
  const checked = photos.map((p) => {
    const c = checkUpload(p.bytes, "photo", settings.maxPhotoBytes);
    if (!c.ok) throw new EngagementError(c.error);
    return { bytes: p.bytes, type: c.type };
  });

  const booking = await prisma.booking.findUnique({
    where: { id: data.bookingId },
    select: {
      id: true,
      code: true,
      customerId: true,
      status: true,
      date: true,
      hallId: true,
      hall: { select: { name: true, managerId: true } },
      review: { select: { id: true } },
    },
  });
  if (!booking || booking.customerId !== actor.id) throw new EngagementError("notFound");
  const ok = reviewEligibility({
    status: booking.status,
    eventDate: toIsoDate(booking.date),
    today: todayIn(settings.timezone, now),
    hasReview: !!booking.review,
    windowDays: settings.reviewWindowDays,
  });
  if (!ok.ok) throw new EngagementError(ok.reason);

  const storage = getStorage();
  const keys: string[] = [];
  try {
    for (const p of checked) {
      const key = `private/reviews/${booking.id}/${randomUUID()}.${p.type.ext}`;
      await storage.put(key, p.bytes, p.type.mime);
      keys.push(key);
    }
    return await prisma.$transaction(async (tx) => {
      const review = await tx.review.create({
        data: {
          bookingId: booking.id,
          hallId: booking.hallId,
          customerId: actor.id,
          rating: data.rating,
          subRatings: data.subRatings,
          comment: data.comment,
          photos: keys,
        },
      });
      await recomputeHallRating(tx, booking.hallId);
      await notify(tx, {
        userIds: [booking.hall.managerId],
        type: "NEW_REVIEW",
        title: t.notifications.newReviewTitle,
        body: fmt(t.notifications.newReviewBody, {
          hall: booking.hall.name,
          rating: formatNumber(data.rating, settings.digits),
        }),
        payload: { reviewId: review.id, bookingId: booking.id, href: hallReviewsPath },
      });
      return review;
    });
  } catch (e) {
    await Promise.all(keys.map((k) => storage.delete(k).catch(() => undefined)));
    // A second submit racing the first hits the unique bookingId.
    if (e && typeof e === "object" && "code" in e && e.code === "P2002")
      throw new EngagementError("alreadyReviewed");
    throw e;
  }
}

/** Loads a review with its hall and checks that the actor manages that hall. */
async function reviewForManager(db: Db, actor: Actor, reviewId: string) {
  assertActive(actor);
  if (actor.role !== "HALL_MANAGER") throw new EngagementError("forbidden");
  const review = await db.review.findUnique({
    where: { id: reviewId },
    include: {
      hall: { select: { id: true, name: true, managerId: true } },
      booking: { select: { code: true } },
    },
  });
  if (!review || review.hall.managerId !== actor.id) throw new EngagementError("notFound");
  return review;
}

/** H-11: the hall replies once, publicly. */
export async function replyToReview(actor: Actor, input: unknown, now: Date = new Date()) {
  const { reviewId, reply } = parseOrThrow(reviewReplySchema, input);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Review" WHERE id = ${reviewId} FOR UPDATE`;
    const review = await reviewForManager(tx, actor, reviewId);
    if (review.hallReply) throw new EngagementError("alreadyReplied");
    await tx.review.update({
      where: { id: review.id },
      data: { hallReply: reply, hallRepliedAt: now },
    });
    await notify(tx, {
      userIds: [review.customerId],
      type: "REVIEW_REPLIED",
      title: t.notifications.reviewRepliedTitle,
      body: fmt(t.notifications.reviewRepliedBody, { hall: review.hall.name }),
      payload: { reviewId: review.id, href: bookingPath(review.booking.code) },
    });
  });
}

/** A-08: the hall manager reports an abusive review to the admin. It stays public until decided. */
export async function flagReview(actor: Actor, input: unknown, now: Date = new Date()) {
  const { reviewId, reason } = parseOrThrow(reviewFlagSchema, input);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Review" WHERE id = ${reviewId} FOR UPDATE`;
    const review = await reviewForManager(tx, actor, reviewId);
    if (review.status !== "VISIBLE") throw new EngagementError("alreadyFlagged");
    await tx.review.update({
      where: { id: review.id },
      data: { status: "FLAGGED", flagReason: reason, flaggedAt: now },
    });
    await notify(tx, {
      userIds: await activeAdminIds(tx),
      type: "REVIEW_FLAGGED",
      title: t.notifications.reviewFlaggedTitle,
      body: fmt(t.notifications.reviewFlaggedBody, { hall: review.hall.name, reason }),
      payload: { reviewId: review.id, href: "/admin/reviews?filter=flagged" },
    });
  });
}

function assertAdmin(actor: Actor) {
  assertActive(actor);
  if (actor.role !== "ADMIN") throw new EngagementError("forbidden");
}

/**
 * A-08: the admin hides a review (reason shown to its author), restores a
 * hidden one, or dismisses a report. Audited; the rating is recomputed.
 * The admin never edits the review's text.
 */
export async function moderateReview(actor: Actor, input: unknown, now: Date = new Date()) {
  assertAdmin(actor);
  const { reviewId, action, reason } = parseOrThrow(reviewModerationSchema, input);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Review" WHERE id = ${reviewId} FOR UPDATE`;
    const review = await tx.review.findUnique({
      where: { id: reviewId },
      include: {
        hall: { select: { id: true, name: true, managerId: true } },
        booking: { select: { code: true } },
      },
    });
    if (!review) throw new EngagementError("notFound");

    let data: Prisma.ReviewUpdateInput;
    if (action === "hide") {
      if (review.status === "HIDDEN") throw new EngagementError("validation");
      data = { status: "HIDDEN", hiddenReason: reason, moderatedAt: now };
    } else if (action === "restore") {
      if (review.status !== "HIDDEN") throw new EngagementError("validation");
      data = { status: "VISIBLE", hiddenReason: null, moderatedAt: now };
    } else {
      if (review.status !== "FLAGGED") throw new EngagementError("notFlagged");
      data = { status: "VISIBLE", moderatedAt: now };
    }
    const updated = await tx.review.update({ where: { id: review.id }, data });
    const rating = await recomputeHallRating(tx, review.hallId);
    await writeAudit(tx, {
      actorId: actor.id,
      action:
        action === "hide"
          ? "REVIEW_HIDDEN"
          : action === "restore"
            ? "REVIEW_RESTORED"
            : "REVIEW_FLAG_DISMISSED",
      entityType: "Review",
      entityId: review.id,
      before: { status: review.status, flagReason: review.flagReason },
      after: {
        status: updated.status,
        reason: reason || null,
        hallId: review.hallId,
        hallRating: rating.avg,
        hallRatingCount: rating.count,
      },
    });
    if (action === "hide")
      await notify(tx, {
        userIds: [review.customerId],
        type: "REVIEW_HIDDEN",
        title: t.notifications.reviewHiddenTitle,
        body: fmt(t.notifications.reviewHiddenBody, { hall: review.hall.name, reason }),
        payload: { reviewId: review.id, href: bookingPath(review.booking.code) },
      });
    if (review.status === "FLAGGED")
      await notify(tx, {
        userIds: [review.hall.managerId],
        type: "REVIEW_FLAG_DECIDED",
        title: t.notifications.reviewFlagDecidedTitle,
        body: fmt(
          action === "hide"
            ? t.notifications.reviewFlagUpheldBody
            : t.notifications.reviewFlagDismissedBody,
          { hall: review.hall.name },
        ),
        payload: { reviewId: review.id, href: hallReviewsPath },
      });
    return updated;
  });
}

/** A-08: the admin hides or shows one hall photo (never edits or deletes it). Audited. */
export async function moderateHallPhoto(actor: Actor, input: unknown) {
  assertAdmin(actor);
  const { photoId, status } = parseOrThrow(photoModerationSchema, input);
  return prisma.$transaction(async (tx) => {
    const photo = await tx.hallPhoto.findUnique({
      where: { id: photoId },
      include: { hall: { select: { id: true, name: true, managerId: true } } },
    });
    if (!photo) throw new EngagementError("notFound");
    if (photo.status === status) return photo;
    const updated = await tx.hallPhoto.update({ where: { id: photo.id }, data: { status } });
    await writeAudit(tx, {
      actorId: actor.id,
      action: status === "HIDDEN" ? "HALL_PHOTO_HIDDEN" : "HALL_PHOTO_SHOWN",
      entityType: "Hall",
      entityId: photo.hallId,
      before: { photoId: photo.id, status: photo.status },
      after: { photoId: photo.id, status },
    });
    if (status === "HIDDEN")
      await notify(tx, {
        userIds: [photo.hall.managerId],
        type: "HALL_PHOTO_HIDDEN",
        title: t.notifications.photoHiddenTitle,
        body: fmt(t.notifications.photoHiddenBody, { hall: photo.hall.name }),
        payload: {
          hallId: photo.hallId,
          href: `/hall-dashboard/halls/${photo.hallId}/edit/photos`,
        },
      });
    return updated;
  });
}

/** S-03: after the event, ask the customer to rate the hall (once per booking). */
export async function requestReview(
  db: Db,
  booking: { id: string; code: string; customerId: string; hall: { name: string } },
) {
  await notify(db, {
    userIds: [booking.customerId],
    type: "REVIEW_REQUEST",
    dedupeKey: `REVIEW_REQUEST:${booking.id}`,
    title: t.notifications.reviewRequestTitle,
    body: fmt(t.notifications.reviewRequestBody, { hall: booking.hall.name }),
    payload: { bookingId: booking.id, href: `${bookingPath(booking.code)}#review` },
  });
}

export { reviewerDisplayName };
