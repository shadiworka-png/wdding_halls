import Image from "next/image";
import Link from "next/link";
import { MapPin, Star, Users } from "lucide-react";
import { t, fmt } from "@/lib/i18n";
import { formatMoney, formatNumber, type DigitStyle } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import type { HallCardData } from "@/server/halls/queries";

export function HallCard({
  hall,
  currency,
  digits,
  query = "",
  price,
  note,
  actions,
}: {
  hall: HallCardData;
  currency: string;
  digits: DigitStyle;
  /** Appended to the hall link, e.g. "?date=2027-01-14&period=EVENING". */
  query?: string;
  /** Overrides the "starting from" price, e.g. the price on a searched date. */
  price?: { amount: number; label: string };
  /** A short line under the title, e.g. "available on …". */
  note?: string;
  /** Buttons over the photo (favourite, compare); they sit above the card link. */
  actions?: React.ReactNode;
}) {
  const shownPrice =
    price ??
    (hall.startingPrice !== null
      ? { amount: hall.startingPrice, label: t.hall.startingFrom }
      : null);
  return (
    <article className="group border-border bg-surface focus-within:outline-ring relative flex flex-col overflow-hidden rounded-lg border shadow-[var(--shadow-card)] focus-within:outline-2 focus-within:outline-offset-2">
      <div className="bg-muted relative aspect-[4/3] overflow-hidden">
        {hall.coverUrl && (
          <Image
            src={hall.coverUrl}
            alt={hall.coverAlt}
            fill
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        )}
        <Badge variant="neutral" className="bg-surface/95 text-foreground absolute start-3 top-3">
          {t.hallType[hall.type]}
        </Badge>
        {actions && (
          <div className="absolute end-3 top-3 z-10 flex items-start gap-2">{actions}</div>
        )}
      </div>
      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex items-start justify-between gap-3">
          <h3 className="text-lg leading-snug font-semibold">
            <Link
              href={`/halls/${encodeURIComponent(hall.slug)}${query}`}
              className="outline-none after:absolute after:inset-0 hover:underline"
            >
              {hall.name}
            </Link>
          </h3>
          <span className="flex shrink-0 items-center gap-1 text-sm">
            <Star className="text-gold size-4 fill-current" aria-hidden />
            {hall.ratingCount > 0 ? (
              <>
                <span className="sr-only">{t.hall.rating}:</span>
                {formatNumber(Math.round(hall.ratingAvg * 10) / 10, digits)}
                <span className="text-muted-foreground">
                  ({formatNumber(hall.ratingCount, digits)})
                </span>
              </>
            ) : (
              <span className="text-muted-foreground">{t.hall.noRating}</span>
            )}
          </span>
        </div>
        <p className="text-muted-foreground flex items-center gap-1.5 text-sm">
          <MapPin className="size-4 shrink-0" aria-hidden />
          {hall.city}، {hall.area}
        </p>
        <p className="text-muted-foreground flex items-center gap-1.5 text-sm">
          <Users className="size-4 shrink-0" aria-hidden />
          {fmt(t.hall.guestsRange, {
            min: formatNumber(hall.capacityMin, digits),
            max: formatNumber(hall.capacityMax, digits),
          })}
        </p>
        {note && <p className="text-status-available text-sm font-medium">{note}</p>}
        {shownPrice && (
          <p className="border-border mt-auto border-t pt-3">
            <span className="text-muted-foreground text-sm">{shownPrice.label} </span>
            <span className="text-primary text-lg font-bold">
              {formatMoney(shownPrice.amount, currency, digits)}
            </span>
          </p>
        )}
      </div>
    </article>
  );
}

export function HallGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">{children}</div>;
}
