import { fmt, t } from "@/lib/i18n";
import { formatNumber, type DigitStyle } from "@/lib/format";
import { REVIEW_ASPECTS, roundRating, type RatingSummary } from "@/lib/reviews/rules";
import { Stars } from "./stars";

/** Average, star distribution and aspect averages of a hall's public reviews. */
export function RatingSummaryView({
  summary,
  digits,
}: {
  summary: RatingSummary;
  digits: DigitStyle;
}) {
  if (summary.count === 0) return null;
  const max = Math.max(...summary.distribution, 1);
  return (
    <div className="border-border bg-surface grid gap-6 rounded-lg border p-5 sm:grid-cols-[12rem_1fr_1fr]">
      <div className="flex flex-col gap-1">
        <span className="text-4xl font-bold">
          {formatNumber(roundRating(summary.average), digits)}
        </span>
        <Stars value={summary.average} digits={digits} showText={false} size="md" />
        <span className="text-muted-foreground text-sm">
          {fmt(t.reviews.basedOn, { n: formatNumber(summary.count, digits) })}
        </span>
      </div>
      <dl className="flex flex-col gap-1.5 text-sm" aria-label={t.reviews.distribution}>
        {[5, 4, 3, 2, 1].map((star) => {
          const n = summary.distribution[star - 1]!;
          return (
            <div key={star} className="flex items-center gap-2">
              <dt className="w-16 shrink-0">
                {fmt(t.reviews.starRow, { n: formatNumber(star, digits) })}
              </dt>
              <dd className="flex flex-1 items-center gap-2">
                <span className="bg-muted h-2 flex-1 overflow-hidden rounded-full" aria-hidden>
                  <span
                    className="bg-gold block h-full rounded-full"
                    style={{ width: `${(n / max) * 100}%` }}
                  />
                </span>
                <span className="text-muted-foreground w-8 text-end">
                  {formatNumber(n, digits)}
                </span>
              </dd>
            </div>
          );
        })}
      </dl>
      <dl className="flex flex-col gap-1.5 text-sm">
        {REVIEW_ASPECTS.filter((a) => summary.aspects[a] !== undefined).map((a) => (
          <div key={a} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{t.reviews.aspects[a]}</dt>
            <dd className="font-medium">
              {fmt(t.reviews.stars, { n: formatNumber(summary.aspects[a]!, digits) })}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
