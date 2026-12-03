import { fmt, t } from "@/lib/i18n";
import { formatGregorian, formatNumber, type DigitStyle } from "@/lib/format";
import { REVIEW_ASPECTS, parseSubRatings } from "@/lib/reviews/rules";
import { Stars } from "./stars";

export type ReviewCardData = {
  id: string;
  author: string;
  rating: number;
  subRatings: unknown;
  comment: string;
  photoUrls: string[];
  hallReply: string | null;
  createdAt: Date;
};

/** One review: stars, aspects, comment, photos and the hall's reply. */
export function ReviewCard({
  review,
  digits,
  badge,
  children,
}: {
  review: ReviewCardData;
  digits: DigitStyle;
  /** e.g. a status label for the hall or the admin. */
  badge?: React.ReactNode;
  /** Actions under the review (reply, report, moderate). */
  children?: React.ReactNode;
}) {
  const subs = parseSubRatings(review.subRatings);
  return (
    <article
      className="border-border bg-surface flex flex-col gap-3 rounded-lg border p-5"
      data-testid="review"
    >
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{review.author}</span>
          {badge}
        </div>
        <Stars value={review.rating} digits={digits} />
      </header>
      {Object.keys(subs).length > 0 && (
        <dl className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {REVIEW_ASPECTS.filter((a) => subs[a] !== undefined).map((a) => (
            <div key={a} className="flex gap-1">
              <dt>{t.reviews.aspects[a]}:</dt>
              <dd>{fmt(t.reviews.stars, { n: formatNumber(subs[a]!, digits) })}</dd>
            </div>
          ))}
        </dl>
      )}
      {review.comment && <p className="leading-relaxed whitespace-pre-line">{review.comment}</p>}
      {review.photoUrls.length > 0 && (
        <ul className="flex flex-wrap gap-2" aria-label={t.reviews.photos}>
          {review.photoUrls.map((url, i) => (
            <li key={url}>
              <a href={url} target="_blank" rel="noopener" className="block">
                {/* Private, access-checked files: a plain img keeps them out of the image optimiser cache. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={url}
                  alt={fmt(t.reviews.photoN, { n: formatNumber(i + 1, digits) })}
                  loading="lazy"
                  className="border-border size-24 rounded-md border object-cover"
                />
              </a>
            </li>
          ))}
        </ul>
      )}
      <p className="text-muted-foreground text-xs">{formatGregorian(review.createdAt, digits)}</p>
      {review.hallReply && (
        <div className="bg-muted rounded-md p-3 text-sm">
          <p className="font-semibold">{t.reviews.hallReply}</p>
          <p className="whitespace-pre-line">{review.hallReply}</p>
        </div>
      )}
      {children}
    </article>
  );
}
