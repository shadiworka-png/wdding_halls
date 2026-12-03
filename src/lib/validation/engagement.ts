import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { REVIEW_ASPECTS } from "@/lib/reviews/rules";
import { PERIODS, idSchema } from "./hall";

/**
 * Zod schemas for Phase 8 (reviews, favourites, chat, reschedule).
 * Messages are keys of `errors` in messages/ar.ts.
 */
const stars = z.coerce
  .number({ invalid_type_error: "ratingRequired" })
  .int("ratingRequired")
  .min(1, "ratingRequired")
  .max(5, "ratingRequired");

const reason = (min = 5, max = 500) =>
  z.string({ required_error: "noteRequired" }).trim().min(min, "noteRequired").max(max, "tooLong");

// ─── Reviews (C-12, H-11, A-08) ──────────────────────────────────────────

export const reviewSchema = z.object({
  bookingId: idSchema,
  rating: stars,
  subRatings: z.object(
    Object.fromEntries(REVIEW_ASPECTS.map((a) => [a, stars])) as Record<
      (typeof REVIEW_ASPECTS)[number],
      typeof stars
    >,
    { required_error: "ratingRequired", invalid_type_error: "ratingRequired" },
  ),
  comment: z
    .string()
    .trim()
    .max(2000, "tooLong")
    .default("")
    .refine((v) => v.length === 0 || v.length >= 10, "commentTooShort"),
});
export type ReviewInput = z.input<typeof reviewSchema>;

export const reviewReplySchema = z.object({
  reviewId: idSchema,
  reply: z.string({ required_error: "required" }).trim().min(2, "required").max(1000, "tooLong"),
});

export const reviewFlagSchema = z.object({ reviewId: idSchema, reason: reason() });

export const REVIEW_MODERATIONS = ["hide", "restore", "dismissFlag"] as const;
export const reviewModerationSchema = z
  .object({
    reviewId: idSchema,
    action: z.enum(REVIEW_MODERATIONS),
    reason: z.string().trim().max(500, "tooLong").optional().default(""),
  })
  .refine((v) => v.action !== "hide" || v.reason.length >= 5, {
    path: ["reason"],
    message: "noteRequired",
  });

export const photoModerationSchema = z.object({
  photoId: idSchema,
  status: z.enum(["VISIBLE", "HIDDEN"]),
});

// ─── Favourites (C-11) ───────────────────────────────────────────────────

export const favouriteSchema = z.object({ hallId: idSchema, on: z.boolean() });

// ─── Chat (C-14) ─────────────────────────────────────────────────────────

export const MESSAGE_MAX = 1000;
export const messageSchema = z.object({
  bookingId: idSchema,
  body: z
    .string({ required_error: "required" })
    .trim()
    .min(1, "required")
    .max(MESSAGE_MAX, "tooLong"),
});

// ─── Reschedule (C-15) ───────────────────────────────────────────────────

export const rescheduleRequestSchema = z.object({
  bookingId: idSchema,
  date: z.string({ required_error: "required" }).refine(isIsoDate, "invalidDate"),
  period: z.enum(PERIODS, { errorMap: () => ({ message: "required" }) }),
  note: z
    .string()
    .trim()
    .max(500, "tooLong")
    .optional()
    .transform((v) => (v ? v : null)),
});

export const rescheduleDecisionSchema = z
  .object({
    requestId: idSchema,
    decision: z.enum(["APPROVE", "DECLINE"]),
    reason: z.string().trim().max(500, "tooLong").optional().default(""),
  })
  .refine((v) => v.decision === "APPROVE" || v.reason.length >= 5, {
    path: ["reason"],
    message: "noteRequired",
  });

export const rescheduleWithdrawSchema = z.object({ requestId: idSchema });
