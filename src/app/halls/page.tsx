import type { Metadata } from "next";
import Link from "next/link";
import { Building2, ChevronLeft, ChevronRight, X } from "lucide-react";
import { t, fmt } from "@/lib/i18n";
import { formatDay, formatMoney, formatNumber } from "@/lib/format";
import { parseIsoDate, todayIn } from "@/lib/dates";
import {
  hallFiltersQuery,
  hasActiveFilters,
  parseHallFilters,
  searchHorizon,
  type FilterKey,
  type HallFilters,
  type RawSearchParams,
} from "@/lib/halls/search-params";
import { getSettings } from "@/server/settings";
import { searchHalls } from "@/server/halls/search";
import { HallCard, HallGrid } from "@/components/halls/hall-card";
import { HallFiltersForm } from "@/components/halls/hall-filters";
import { SortSelect } from "@/components/halls/sort-select";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import type { Settings } from "@/server/settings/defaults";
import { getCurrentUser } from "@/server/auth/session";
import { favouriteHallIds } from "@/server/favourites/service";
import { HallCardActions } from "@/components/engagement/hall-card-actions";
import { CompareTray } from "@/components/compare/compare-tray";

export const metadata: Metadata = { title: t.halls.title };
export const dynamic = "force-dynamic";

type Chip = { key: FilterKey; value?: string; label: string };

function chipsFor(f: HallFilters, s: Settings): Chip[] {
  const money = (riyals: number) => formatMoney(riyals * 100, s.currency, s.digits);
  const chips: Chip[] = [];
  if (f.city) chips.push({ key: "city", label: f.city });
  if (f.area) chips.push({ key: "area", label: f.area });
  if (f.date)
    chips.push({
      key: "date",
      label: formatDay(parseIsoDate(f.date)!, { dateStyle: "long" }, s.digits),
    });
  if (f.period) chips.push({ key: "period", label: t.period[f.period] });
  if (f.guests) {
    chips.push({
      key: "guests",
      label: fmt(t.halls.chipGuests, { n: formatNumber(f.guests, s.digits) }),
    });
  }
  if (f.priceMin)
    chips.push({
      key: "priceMin",
      label: fmt(t.halls.chipPriceMin, { amount: money(f.priceMin) }),
    });
  if (f.priceMax)
    chips.push({
      key: "priceMax",
      label: fmt(t.halls.chipPriceMax, { amount: money(f.priceMax) }),
    });
  for (const type of f.types) chips.push({ key: "types", value: type, label: t.hallType[type] });
  for (const a of f.amenities) chips.push({ key: "amenities", value: a, label: a });
  if (f.rating) chips.push({ key: "rating", label: fmt(t.halls.chipRating, { n: f.rating }) });
  return chips;
}

function countLabel(n: number, digits: Settings["digits"]) {
  if (n === 0) return t.halls.resultCountNone;
  if (n === 1) return t.halls.resultCountOne;
  return fmt(t.halls.resultCount, { n: formatNumber(n, digits) });
}

export default async function HallsPage({
  searchParams,
}: {
  searchParams: Promise<RawSearchParams>;
}) {
  const settings = await getSettings();
  const today = todayIn(settings.timezone);
  const horizon = searchHorizon(today, settings.calendarMonthsAhead);
  const filters = parseHallFilters(await searchParams, {
    cities: settings.cities,
    amenities: settings.amenities,
    today,
    monthsAhead: settings.calendarMonthsAhead,
  });
  const [result, viewer] = await Promise.all([searchHalls(filters, settings), getCurrentUser()]);
  const favourites =
    viewer?.role === "CUSTOMER"
      ? await favouriteHallIds(
          viewer.id,
          result.items.map((h) => h.id),
        )
      : new Set<string>();
  const chips = chipsFor(filters, settings);
  const sortHidden = [
    ...new URLSearchParams(hallFiltersQuery({ ...filters, sort: "recommended" })),
  ];
  const hallQuery =
    filters.date || filters.period
      ? `?${new URLSearchParams({
          ...(filters.date && { date: filters.date }),
          ...(filters.period && { period: filters.period }),
        })}`
      : "";
  const dateLabel = filters.date
    ? formatDay(parseIsoDate(filters.date)!, { dateStyle: "long" }, settings.digits)
    : "";

  return (
    <div className="mx-auto max-w-7xl px-4 py-10">
      <PageHeader title={t.halls.title} subtitle={t.halls.subtitle} />
      <div className="grid gap-8 lg:grid-cols-[18rem_1fr]">
        <aside>
          <HallFiltersForm
            filters={filters}
            cities={settings.cities}
            amenities={settings.amenities}
            minDate={today}
            maxDate={horizon}
          />
        </aside>

        <section aria-labelledby="results-title" className="flex min-w-0 flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="results-title" className="text-lg font-semibold" aria-live="polite">
              {countLabel(result.total, settings.digits)}
            </h2>
            <SortSelect sort={filters.sort} hidden={sortHidden} />
          </div>

          {chips.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="sr-only">{t.halls.activeFilters}</span>
              <ul className="flex flex-wrap gap-2">
                {chips.map((c) => (
                  <li key={`${c.key}-${c.value ?? ""}`}>
                    <Link
                      href={`/halls${hallFiltersQuery(filters, { without: { key: c.key, value: c.value } })}`}
                      aria-label={fmt(t.halls.removeFilter, { label: c.label })}
                      className="bg-primary-soft text-primary hover:bg-primary-soft/70 inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium"
                    >
                      {c.label}
                      <X className="size-3.5" aria-hidden />
                    </Link>
                  </li>
                ))}
              </ul>
              <Link
                href="/halls"
                className="text-muted-foreground text-sm underline-offset-4 hover:underline"
              >
                {t.halls.clearAll}
              </Link>
            </div>
          )}

          {result.items.length > 0 ? (
            <HallGrid>
              {result.items.map((h) => (
                <HallCard
                  key={h.id}
                  hall={h}
                  currency={settings.currency}
                  digits={settings.digits}
                  query={hallQuery}
                  price={
                    h.price !== null
                      ? {
                          amount: h.price,
                          label: h.priceOnDate ? t.halls.priceOnDate : t.hall.startingFrom,
                        }
                      : undefined
                  }
                  note={filters.date ? fmt(t.halls.availableOn, { date: dateLabel }) : undefined}
                  actions={
                    <HallCardActions hall={h} viewer={viewer} favourite={favourites.has(h.id)} />
                  }
                />
              ))}
            </HallGrid>
          ) : (
            <EmptyState
              icon={<Building2 />}
              title={hasActiveFilters(filters) ? t.halls.noResults : t.home.noHalls}
              description={hasActiveFilters(filters) ? t.halls.noResultsHint : t.home.noHallsHint}
              action={
                hasActiveFilters(filters) ? (
                  <Button asChild variant="outline">
                    <Link href="/halls">{t.halls.clearAll}</Link>
                  </Button>
                ) : undefined
              }
            />
          )}

          {result.pageCount > 1 && (
            <nav
              aria-label={t.halls.pagination}
              className="flex items-center justify-between gap-3 pt-4"
            >
              {result.page > 1 ? (
                <Button asChild variant="outline" size="sm">
                  <Link
                    href={`/halls${hallFiltersQuery(filters, { page: result.page - 1 })}`}
                    rel="prev"
                  >
                    <ChevronRight aria-hidden />
                    {t.halls.previous}
                  </Link>
                </Button>
              ) : (
                <span />
              )}
              <span className="text-muted-foreground text-sm">
                {fmt(t.halls.pageOf, {
                  page: formatNumber(result.page, settings.digits),
                  pages: formatNumber(result.pageCount, settings.digits),
                })}
              </span>
              {result.page < result.pageCount ? (
                <Button asChild variant="outline" size="sm">
                  <Link
                    href={`/halls${hallFiltersQuery(filters, { page: result.page + 1 })}`}
                    rel="next"
                  >
                    {t.halls.next}
                    <ChevronLeft aria-hidden />
                  </Link>
                </Button>
              ) : (
                <span />
              )}
            </nav>
          )}
        </section>
      </div>
      <CompareTray />
    </div>
  );
}
