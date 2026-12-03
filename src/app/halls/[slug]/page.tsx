import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarDays, ChevronRight, ExternalLink, MapPin, Star, Users } from "lucide-react";
import { t, fmt } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/format";
import {
  addMonths,
  compareMonths,
  formatMonthKey,
  monthGrid,
  monthOf,
  parseIsoDate,
  parseMonth,
  todayIn,
  type MonthRef,
} from "@/lib/dates";
import { DAY_TYPES, PERIODS } from "@/lib/validation/hall";
import { buildCalendarMonth } from "@/lib/halls/calendar";
import { toCalendarView } from "@/lib/halls/calendar-view";
import { priceFor, startingPrice, type PriceRow } from "@/lib/halls/pricing";
import { searchHorizon, type RawSearchParams } from "@/lib/halls/search-params";
import { getSettings } from "@/server/settings";
import { getPublicHall } from "@/server/halls/queries";
import { getOccupancy } from "@/server/halls/availability";
import { runBookingTimeouts } from "@/server/bookings/service";
import { HallGallery } from "@/components/halls/hall-gallery";
import { getCurrentUser } from "@/server/auth/session";
import { favouriteHallIds } from "@/server/favourites/service";
import { getHallReviews } from "@/server/reviews/queries";
import { HallCardActions } from "@/components/engagement/hall-card-actions";
import { CompareTray } from "@/components/compare/compare-tray";
import { ReviewCard } from "@/components/reviews/review-card";
import { RatingSummaryView } from "@/components/reviews/rating-summary";
import { Badge as StatusBadge } from "@/components/ui/badge";
import { AvailabilityCalendar } from "@/components/halls/availability-calendar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<RawSearchParams>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const hall = await getPublicHall(decodeURIComponent((await params).slug));
  if (!hall) return {};
  const description = hall.description.slice(0, 160);
  const cover = hall.photos[0];
  return {
    title: hall.name,
    description,
    alternates: { canonical: `/halls/${hall.slug}` },
    openGraph: {
      type: "website",
      title: hall.name,
      description,
      url: `/halls/${hall.slug}`,
      ...(cover ? { images: [{ url: cover.url, alt: cover.alt || hall.name }] } : {}),
    },
  };
}

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

function Section({
  id,
  title,
  children,
}: {
  id?: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id ?? title}-title`} className="scroll-mt-24">
      <h2 id={`${id ?? title}-title`} className="mb-4 text-2xl font-bold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export default async function HallPage({ params, searchParams }: Props) {
  const [{ slug }, sp, settings] = await Promise.all([params, searchParams, getSettings()]);
  const hall = await getPublicHall(decodeURIComponent(slug));
  if (!hall) notFound();

  const { currency, digits } = settings;
  const money = (minor: number) => formatMoney(minor, currency, digits);
  const today = todayIn(settings.timezone);
  const horizon = searchHorizon(today, settings.calendarMonthsAhead);
  const pricing = hall.pricing as PriceRow[];

  // Calendar month: ?month=YYYY-MM, else the month of ?date, else this month; clamped to the horizon.
  const date = one(sp.date);
  const firstMonth = monthOf(today);
  const lastMonth = monthOf(horizon);
  let month: MonthRef =
    parseMonth(one(sp.month)) ?? (parseIsoDate(date) ? monthOf(date!) : firstMonth);
  if (compareMonths(month, firstMonth) < 0) month = firstMonth;
  if (compareMonths(month, lastMonth) > 0) month = lastMonth;

  // Release holds whose payment time ran out, so the calendar is never stale.
  await runBookingTimeouts(settings, new Date(), { hallId: hall.id });
  const grid = monthGrid(month, settings.weekStartsOn);
  const occupancy = await getOccupancy([hall.id], grid[0]![0]!, grid.at(-1)!.at(-1)!);
  const weeks = buildCalendarMonth({
    month,
    weekStartsOn: settings.weekStartsOn,
    today,
    horizon,
    pricing,
    occupancy: occupancy.get(hall.id),
    rules: settings,
  });
  const view = toCalendarView({ month, weeks, today, currency, digits });
  const monthHref = (m: MonthRef) => `/halls/${hall.slug}?month=${formatMonthKey(m)}#calendar`;
  const prev = addMonths(month, -1);
  const next = addMonths(month, 1);

  const reviewsPage = Math.max(1, Math.min(500, Number(one(sp.reviews)) || 1));
  const [reviews, viewer] = await Promise.all([
    getHallReviews(hall.id, reviewsPage),
    getCurrentUser(),
  ]);
  const isFavourite =
    viewer?.role === "CUSTOMER"
      ? (await favouriteHallIds(viewer.id, [hall.id])).has(hall.id)
      : false;
  const reviewsHref = (p: number) => `/halls/${hall.slug}?reviews=${p}#reviews`;

  const fromPrice = startingPrice(pricing);
  const offeredDayTypes = DAY_TYPES.filter((dt) => pricing.some((p) => p.dayType === dt));
  const tiers = [...settings.cancellationTiers].sort((a, b) => b.minDaysBefore - a.minDaysBefore);
  const mapsQuery = hall.lat !== null && hall.lng !== null ? `${hall.lat},${hall.lng}` : null;
  const bbox =
    hall.lat !== null && hall.lng !== null
      ? [hall.lng - 0.01, hall.lat - 0.006, hall.lng + 0.01, hall.lat + 0.006].join(",")
      : null;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8">
      <Link
        href="/halls"
        className="text-muted-foreground hover:text-foreground mb-4 inline-flex items-center gap-1 text-sm"
      >
        <ChevronRight className="size-4" aria-hidden />
        {t.hallPage.backToResults}
      </Link>

      <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-bold sm:text-4xl">{hall.name}</h1>
            <Badge variant="primary">{t.hallType[hall.type]}</Badge>
          </div>
          <p className="text-muted-foreground flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="flex items-center gap-1.5">
              <MapPin className="size-4" aria-hidden />
              {hall.city}، {hall.area}
            </span>
            <span className="flex items-center gap-1.5">
              <Users className="size-4" aria-hidden />
              {fmt(t.hall.guestsRange, {
                min: formatNumber(hall.capacityMin, digits),
                max: formatNumber(hall.capacityMax, digits),
              })}
            </span>
            <span className="flex items-center gap-1.5">
              <Star className="text-gold size-4 fill-current" aria-hidden />
              {hall.ratingCount > 0 ? (
                <>
                  <span className="sr-only">{t.hall.rating}:</span>
                  {fmt(t.hallPage.outOf5, {
                    n: formatNumber(Math.round(hall.ratingAvg * 10) / 10, digits),
                  })}{" "}
                  ({fmt(t.hallPage.reviewsCount, { n: formatNumber(hall.ratingCount, digits) })})
                </>
              ) : (
                t.hall.noRating
              )}
            </span>
          </p>
        </div>
        <div className="flex items-start gap-2">
          <HallCardActions hall={hall} viewer={viewer} favourite={isFavourite} />
        </div>
      </header>

      <div className="grid gap-10 lg:grid-cols-[1fr_20rem]">
        <div className="flex min-w-0 flex-col gap-12">
          <HallGallery photos={hall.photos.map((p) => ({ ...p, alt: p.alt || hall.name }))} />

          <Section title={t.hallPage.about}>
            <p className="leading-loose whitespace-pre-line">{hall.description}</p>
          </Section>

          <Section id="calendar" title={t.calendar.title}>
            <p className="text-muted-foreground mb-4">{t.calendar.subtitle}</p>
            <AvailabilityCalendar
              key={formatMonthKey(month)}
              view={view}
              prevHref={compareMonths(prev, firstMonth) >= 0 ? monthHref(prev) : null}
              nextHref={compareMonths(next, lastMonth) <= 0 ? monthHref(next) : null}
              initialDate={date}
              bookPath={`/account/book/${hall.slug}`}
            />
          </Section>

          <Section title={t.hallPage.prices}>
            <p className="text-muted-foreground mb-4">{t.hallPage.pricesHint}</p>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.hallPage.periodCol}</TableHead>
                  {offeredDayTypes.map((dt) => (
                    <TableHead key={dt}>{t.hallForm.dayType[dt]}</TableHead>
                  ))}
                </TableRow>
              </TableHeader>
              <TableBody>
                {PERIODS.filter((p) => pricing.some((r) => r.period === p)).map((period) => (
                  <TableRow key={period}>
                    <TableCell className="font-medium">{t.period[period]}</TableCell>
                    {offeredDayTypes.map((dt) => {
                      const price = priceFor(pricing, period, dt);
                      return (
                        <TableCell key={dt}>
                          {price === null ? (
                            <span className="text-muted-foreground">{t.hallPage.notOffered}</span>
                          ) : (
                            money(price)
                          )}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Section>

          {hall.packages.length > 0 && (
            <Section title={t.hallPage.packages}>
              <ul className="grid gap-4 sm:grid-cols-2">
                {hall.packages.map((p) => (
                  <li
                    key={p.id}
                    className="border-border bg-surface flex flex-col gap-2 rounded-lg border p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-semibold">{p.name}</h3>
                      <span className="text-primary font-bold">{money(p.price)}</span>
                    </div>
                    {p.description && (
                      <p className="text-muted-foreground text-sm">{p.description}</p>
                    )}
                    {p.maxGuests && (
                      <p className="text-muted-foreground text-sm">
                        {fmt(t.hallPage.upToGuests, { n: formatNumber(p.maxGuests, digits) })}
                      </p>
                    )}
                    {p.includedItems.length > 0 && (
                      <ul className="flex list-disc flex-col gap-1 ps-5 text-sm">
                        {p.includedItems.map((item) => (
                          <li key={item}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {hall.services.length > 0 && (
            <Section title={t.hallPage.services}>
              <ul className="divide-border border-border bg-surface divide-y rounded-lg border">
                {hall.services.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 px-5 py-3">
                    <span>{s.name}</span>
                    <span className="text-sm">
                      <span className="font-semibold">{money(s.price)}</span>{" "}
                      <span className="text-muted-foreground">
                        {s.priceType === "PER_GUEST" ? t.hallPage.perGuest : t.hallPage.flat}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </Section>
          )}

          {hall.amenities.length > 0 && (
            <Section title={t.hallPage.amenities}>
              <ul className="flex flex-wrap gap-2">
                {hall.amenities.map((a) => (
                  <li key={a} className="bg-muted rounded-full px-3 py-1.5 text-sm">
                    {a}
                  </li>
                ))}
              </ul>
            </Section>
          )}

          <Section title={t.hallPage.location}>
            <p className="mb-3 flex items-center gap-1.5">
              <MapPin className="size-4" aria-hidden />
              {hall.city}، {hall.area}
            </p>
            {bbox && mapsQuery && (
              <div className="flex flex-col gap-2">
                <iframe
                  title={t.hallPage.map}
                  src={`https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${mapsQuery}`}
                  className="border-border aspect-[16/9] w-full rounded-lg border"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                />
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${mapsQuery}`}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="text-primary inline-flex items-center gap-1.5 text-sm underline-offset-4 hover:underline"
                >
                  <ExternalLink className="size-4" aria-hidden />
                  {t.hallPage.openInMaps}
                </a>
              </div>
            )}
          </Section>

          <Section title={t.hallPage.policies}>
            {hall.policies && <p className="mb-4 whitespace-pre-line">{hall.policies}</p>}
            <h3 className="mb-2 font-semibold">{t.hallPage.cancellation}</h3>
            <ul className="flex list-disc flex-col gap-1 ps-5">
              {tiers.map((tier, i) => (
                <li key={tier.minDaysBefore}>
                  {tier.minDaysBefore > 0
                    ? fmt(t.hallPage.cancellationTier, {
                        days: formatNumber(tier.minDaysBefore, digits),
                        percent: formatNumber(tier.refundPercent, digits),
                      })
                    : fmt(t.hallPage.cancellationTierLast, {
                        days: formatNumber(tiers[i - 1]?.minDaysBefore ?? 0, digits),
                        percent: formatNumber(tier.refundPercent, digits),
                      })}
                </li>
              ))}
              <li>
                {fmt(t.hallPage.cancellationHall, {
                  percent: formatNumber(settings.hallOrPlatformCancellationRefundPercent, digits),
                })}
              </li>
            </ul>
            <p className="text-muted-foreground mt-3 text-sm">
              {fmt(t.hallPage.depositNote, {
                percent: formatNumber(settings.depositPercent, digits),
              })}
            </p>
          </Section>

          <Section id="reviews" title={t.hallPage.reviews}>
            {reviews.summary.count === 0 ? (
              <p className="text-muted-foreground">{t.hallPage.noReviews}</p>
            ) : (
              <div className="flex flex-col gap-4">
                <RatingSummaryView summary={reviews.summary} digits={digits} />
                <ul className="flex flex-col gap-4">
                  {reviews.reviews.map((r) => (
                    <li key={r.id}>
                      <ReviewCard review={r} digits={digits} />
                    </li>
                  ))}
                </ul>
                {reviews.pages > 1 && (
                  <nav
                    aria-label={t.hallPage.reviews}
                    className="flex items-center justify-between gap-3 text-sm"
                  >
                    {reviewsPage > 1 ? (
                      <Link
                        className="text-primary hover:underline"
                        href={reviewsHref(reviewsPage - 1)}
                      >
                        {t.reviews.prev}
                      </Link>
                    ) : (
                      <span />
                    )}
                    <StatusBadge>
                      {fmt(t.reviews.page, {
                        n: formatNumber(reviewsPage, digits),
                        total: formatNumber(reviews.pages, digits),
                      })}
                    </StatusBadge>
                    {reviewsPage < reviews.pages ? (
                      <Link
                        className="text-primary hover:underline"
                        href={reviewsHref(reviewsPage + 1)}
                      >
                        {t.reviews.next}
                      </Link>
                    ) : (
                      <span />
                    )}
                  </nav>
                )}
              </div>
            )}
          </Section>
        </div>

        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="border-border bg-surface flex flex-col gap-4 rounded-lg border p-6 shadow-[var(--shadow-card)]">
            {fromPrice !== null && (
              <p>
                <span className="text-muted-foreground block text-sm">
                  {t.hallPage.startingFrom}
                </span>
                <span className="text-primary text-3xl font-bold">{money(fromPrice)}</span>
              </p>
            )}
            <dl className="flex flex-col gap-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{t.hallPage.capacity}</dt>
                <dd>
                  {fmt(t.hall.guestsRange, {
                    min: formatNumber(hall.capacityMin, digits),
                    max: formatNumber(hall.capacityMax, digits),
                  })}
                </dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="text-muted-foreground">{t.hallPage.type}</dt>
                <dd>{t.hallType[hall.type]}</dd>
              </div>
            </dl>
            <Button asChild size="lg">
              <a href="#calendar">
                <CalendarDays aria-hidden />
                {t.hallPage.checkAvailability}
              </a>
            </Button>
            <p className="text-muted-foreground text-xs">
              {fmt(t.hallPage.depositNote, {
                percent: formatNumber(settings.depositPercent, digits),
              })}
            </p>
          </div>
        </aside>
      </div>
      <CompareTray />
    </div>
  );
}
