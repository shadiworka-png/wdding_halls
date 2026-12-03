import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  PUBLIC_REVIEW_STATUSES,
  isPublicReview,
  reviewerDisplayName,
  summarizeRatings,
} from "@/lib/reviews/rules";

/**
 * Review reads. The public only ever sees public reviews (VISIBLE / FLAGGED),
 * with the reviewer's first name. Photos are referenced by index and served
 * through /api/review-photos, which re-checks visibility.
 */
export const REVIEWS_PAGE_SIZE = 10;

export function reviewPhotoUrls(review: { id: string; photos: string[] }) {
  return review.photos.map((_, i) => `/api/review-photos/${review.id}/${i}`);
}

const publicSelect = {
  id: true,
  rating: true,
  subRatings: true,
  comment: true,
  photos: true,
  hallReply: true,
  hallRepliedAt: true,
  createdAt: true,
  customer: { select: { name: true } },
} satisfies Prisma.ReviewSelect;

/** One page of a hall's public reviews, newest first, with the rating summary. */
export async function getHallReviews(hallId: string, page = 1) {
  const where: Prisma.ReviewWhereInput = {
    hallId,
    status: { in: [...PUBLIC_REVIEW_STATUSES] },
  };
  const [rows, all] = await Promise.all([
    prisma.review.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (Math.max(1, page) - 1) * REVIEWS_PAGE_SIZE,
      take: REVIEWS_PAGE_SIZE,
      select: publicSelect,
    }),
    prisma.review.findMany({ where, select: { rating: true, subRatings: true } }),
  ]);
  return {
    summary: summarizeRatings(all),
    pages: Math.max(1, Math.ceil(all.length / REVIEWS_PAGE_SIZE)),
    reviews: rows.map(({ customer, photos, ...r }) => ({
      ...r,
      author: reviewerDisplayName(customer.name),
      photoUrls: reviewPhotoUrls({ id: r.id, photos }),
    })),
  };
}

/** The customer's own review of a booking (any status), for the booking page. */
export async function getBookingReview(bookingId: string) {
  const r = await prisma.review.findUnique({ where: { bookingId } });
  return r ? { ...r, photoUrls: reviewPhotoUrls(r), isPublic: isPublicReview(r.status) } : null;
}

export const MANAGER_REVIEW_FILTERS = ["all", "unanswered", "flagged", "hidden"] as const;
export type ManagerReviewFilter = (typeof MANAGER_REVIEW_FILTERS)[number];

/** H-11: reviews of the manager's halls. */
export async function listManagerReviews(
  managerId: string,
  filter: ManagerReviewFilter,
  hallId?: string,
) {
  const where: Prisma.ReviewWhereInput = {
    hall: { managerId, ...(hallId ? { id: hallId } : {}) },
  };
  if (filter === "unanswered") Object.assign(where, { hallReply: null, status: { not: "HIDDEN" } });
  if (filter === "flagged") where.status = "FLAGGED";
  if (filter === "hidden") where.status = "HIDDEN";
  const rows = await prisma.review.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 100,
    include: {
      hall: { select: { id: true, name: true, slug: true } },
      customer: { select: { name: true } },
      booking: { select: { code: true, date: true, period: true } },
    },
  });
  return rows.map(({ customer, ...r }) => ({
    ...r,
    author: reviewerDisplayName(customer.name),
    photoUrls: reviewPhotoUrls(r),
  }));
}

export const ADMIN_REVIEW_FILTERS = ["flagged", "all", "hidden"] as const;
export type AdminReviewFilter = (typeof ADMIN_REVIEW_FILTERS)[number];
export const ADMIN_REVIEWS_PAGE_SIZE = 25;

/** A-08: the moderation queue. */
export async function listAdminReviews(filter: AdminReviewFilter, page = 1) {
  const where: Prisma.ReviewWhereInput =
    filter === "flagged" ? { status: "FLAGGED" } : filter === "hidden" ? { status: "HIDDEN" } : {};
  const [rows, total] = await Promise.all([
    prisma.review.findMany({
      where,
      orderBy: filter === "flagged" ? { flaggedAt: "asc" } : { createdAt: "desc" },
      skip: (Math.max(1, page) - 1) * ADMIN_REVIEWS_PAGE_SIZE,
      take: ADMIN_REVIEWS_PAGE_SIZE,
      include: {
        hall: { select: { id: true, name: true, slug: true } },
        customer: { select: { name: true } },
        booking: { select: { code: true } },
      },
    }),
    prisma.review.count({ where }),
  ]);
  return {
    total,
    pages: Math.max(1, Math.ceil(total / ADMIN_REVIEWS_PAGE_SIZE)),
    reviews: rows.map((r) => ({ ...r, photoUrls: reviewPhotoUrls(r) })),
  };
}

export function countFlaggedReviews() {
  return prisma.review.count({ where: { status: "FLAGGED" } });
}
