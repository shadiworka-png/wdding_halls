import { daysBetween, type IsoDate } from "@/lib/dates";

/**
 * Review rules (SPEC §5.5, C-12, H-11, A-08). Pure: no DB.
 *
 *  - Only the customer of a COMPLETED booking may review it, once, within
 *    `reviewWindowDays` of the event.
 *  - VISIBLE and FLAGGED reviews are public: a report waits for the admin and
 *    does not hide the review by itself. HIDDEN reviews are not public.
 *  - The hall rating is the average of the public reviews.
 */
export const REVIEW_ASPECTS = ["cleanliness", "service", "value", "location"] as const;
export type ReviewAspect = (typeof REVIEW_ASPECTS)[number];
export type SubRatings = Partial<Record<ReviewAspect, number>>;

export const PUBLIC_REVIEW_STATUSES = ["VISIBLE", "FLAGGED"] as const;

export function isPublicReview(status: string): boolean {
  return (PUBLIC_REVIEW_STATUSES as readonly string[]).includes(status);
}

export type ReviewBlock = "notCompleted" | "alreadyReviewed" | "reviewWindowClosed";

export function reviewEligibility(input: {
  status: string;
  eventDate: IsoDate;
  today: IsoDate;
  hasReview: boolean;
  windowDays: number;
}): { ok: true; daysLeft: number } | { ok: false; reason: ReviewBlock } {
  if (input.status !== "COMPLETED") return { ok: false, reason: "notCompleted" };
  if (input.hasReview) return { ok: false, reason: "alreadyReviewed" };
  const since = daysBetween(input.eventDate, input.today);
  if (since > input.windowDays) return { ok: false, reason: "reviewWindowClosed" };
  return { ok: true, daysLeft: input.windowDays - since };
}

/** Reads `Review.subRatings` JSON, keeping only known aspects rated 1–5. */
export function parseSubRatings(value: unknown): SubRatings {
  const out: SubRatings = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const a of REVIEW_ASPECTS) {
    const v = (value as Record<string, unknown>)[a];
    if (typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5) out[a] = v;
  }
  return out;
}

export type RatingSummary = {
  count: number;
  /** Average of the overall ratings, 0 when there are none. */
  average: number;
  /** How many reviews gave each star (index 0 = 1 star … 4 = 5 stars). */
  distribution: [number, number, number, number, number];
  aspects: Partial<Record<ReviewAspect, number>>;
};

/** One decimal, as shown on cards ("4.3"). */
export function roundRating(n: number): number {
  return Math.round(n * 10) / 10;
}

/** Summary of the public reviews of a hall. Pass only public reviews. */
export function summarizeRatings(
  reviews: { rating: number; subRatings: unknown }[],
): RatingSummary {
  const distribution: RatingSummary["distribution"] = [0, 0, 0, 0, 0];
  let sum = 0;
  const aspectSum: Partial<Record<ReviewAspect, { s: number; n: number }>> = {};
  for (const r of reviews) {
    sum += r.rating;
    distribution[Math.min(5, Math.max(1, r.rating)) - 1]!++;
    const subs = parseSubRatings(r.subRatings);
    for (const a of REVIEW_ASPECTS) {
      const v = subs[a];
      if (v === undefined) continue;
      const acc = (aspectSum[a] ??= { s: 0, n: 0 });
      acc.s += v;
      acc.n++;
    }
  }
  const aspects: RatingSummary["aspects"] = {};
  for (const a of REVIEW_ASPECTS) {
    const acc = aspectSum[a];
    if (acc && acc.n > 0) aspects[a] = roundRating(acc.s / acc.n);
  }
  return {
    count: reviews.length,
    average: reviews.length ? sum / reviews.length : 0,
    distribution,
    aspects,
  };
}

/** The reviewer's public name: first name only (privacy). */
export function reviewerDisplayName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}
