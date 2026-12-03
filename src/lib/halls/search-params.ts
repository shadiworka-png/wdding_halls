/**
 * Hall search filters live in the URL so results are shareable (SPEC §5.2).
 * Parsing is lenient: a bad or unknown value is dropped, never an error page.
 * Prices in the URL are whole riyals (what the customer types); the server
 * converts them to minor units.
 */
import { z } from "zod";
import { HALL_TYPES, PERIODS } from "@/lib/validation/hall";
import { addMonths, firstDayOfMonth, monthOf, parseIsoDate, type IsoDate } from "@/lib/dates";
import type { CityConfig } from "@/server/settings/defaults";
import type { PeriodValue } from "./availability";

export const HALL_SORTS = [
  "recommended",
  "price_asc",
  "price_desc",
  "rating",
  "capacity",
  "newest",
] as const;
export type HallSort = (typeof HALL_SORTS)[number];
export const RATING_FILTERS = [3, 4] as const;
export type HallTypeValue = (typeof HALL_TYPES)[number];

export type HallFilters = {
  city?: string;
  area?: string;
  date?: IsoDate;
  period?: PeriodValue;
  guests?: number;
  priceMin?: number;
  priceMax?: number;
  types: HallTypeValue[];
  amenities: string[];
  rating?: 3 | 4;
  sort: HallSort;
  page: number;
};

export type RawSearchParams = Record<string, string | string[] | undefined>;

export type FilterContext = {
  cities: readonly CityConfig[];
  amenities: readonly string[];
  today: IsoDate;
  /** Furthest month a customer may search, counted from today's month. */
  monthsAhead: number;
};

const MAX_PRICE_RIYALS = 10_000_000;
const MAX_GUESTS = 100_000;

function first(v: string | string[] | undefined): string | undefined {
  const s = Array.isArray(v) ? v[0] : v;
  const trimmed = s?.trim();
  return trimmed ? trimmed : undefined;
}

function all(v: string | string[] | undefined): string[] {
  const list = Array.isArray(v) ? v : v ? [v] : [];
  return [...new Set(list.flatMap((s) => s.split(",")).map((s) => s.trim()))].filter(Boolean);
}

const wholeNumber = (max: number) => z.coerce.number().int().min(0).max(max);

function num(v: string | undefined, max: number): number | undefined {
  if (v === undefined) return undefined;
  const r = wholeNumber(max).safeParse(v);
  return r.success ? r.data : undefined;
}

/** Last day customers may search: the end of the month `monthsAhead` after today's. */
export function searchHorizon(today: IsoDate, monthsAhead: number): IsoDate {
  const after = firstDayOfMonth(addMonths(monthOf(today), monthsAhead + 1));
  const d = parseIsoDate(after)!;
  d.setUTCDate(0);
  return d.toISOString().slice(0, 10);
}

export function parseHallFilters(sp: RawSearchParams, ctx: FilterContext): HallFilters {
  const f: HallFilters = { types: [], amenities: [], sort: "recommended", page: 1 };

  const city = first(sp.city);
  const cityConfig = ctx.cities.find((c) => c.name === city);
  if (cityConfig) f.city = cityConfig.name;
  const area = first(sp.area);
  const areaPool = cityConfig ? cityConfig.areas : ctx.cities.flatMap((c) => c.areas);
  if (area && areaPool.includes(area)) f.area = area;

  const date = first(sp.date);
  if (date && parseIsoDate(date) && date >= ctx.today) {
    if (date <= searchHorizon(ctx.today, ctx.monthsAhead)) f.date = date;
  }

  const period = first(sp.period);
  if (period && (PERIODS as readonly string[]).includes(period)) f.period = period as PeriodValue;

  const guests = num(first(sp.guests), MAX_GUESTS);
  if (guests) f.guests = guests;

  let priceMin = num(first(sp.priceMin), MAX_PRICE_RIYALS);
  let priceMax = num(first(sp.priceMax), MAX_PRICE_RIYALS);
  if (priceMin !== undefined && priceMax !== undefined && priceMin > priceMax) {
    [priceMin, priceMax] = [priceMax, priceMin];
  }
  if (priceMin) f.priceMin = priceMin;
  if (priceMax) f.priceMax = priceMax;

  f.types = all(sp.type).filter((t): t is HallTypeValue =>
    (HALL_TYPES as readonly string[]).includes(t),
  );
  f.amenities = all(sp.amenity).filter((a) => ctx.amenities.includes(a));

  const rating = Number(first(sp.rating));
  if (rating === 3 || rating === 4) f.rating = rating;

  const sort = first(sp.sort);
  if (sort && (HALL_SORTS as readonly string[]).includes(sort)) f.sort = sort as HallSort;

  const page = num(first(sp.page), 10_000);
  if (page && page > 1) f.page = page;

  return f;
}

export type FilterKey = Exclude<keyof HallFilters, "page">;

/**
 * Query string for a set of filters (default values left out). `without`
 * removes one filter, or one value of a multi-value filter, for the
 * "remove this chip" links. Changing filters always returns to page 1.
 */
export function hallFiltersQuery(
  f: HallFilters,
  opts: { without?: { key: FilterKey; value?: string }; page?: number } = {},
): string {
  const q = new URLSearchParams();
  const skip = (key: FilterKey) => opts.without?.key === key && opts.without.value === undefined;
  const put = (key: FilterKey, value: string | number | undefined) => {
    if (value !== undefined && value !== "" && !skip(key)) q.append(key, String(value));
  };
  put("city", f.city);
  put("area", f.area);
  put("date", f.date);
  put("period", f.period);
  put("guests", f.guests);
  put("priceMin", f.priceMin);
  put("priceMax", f.priceMax);
  for (const v of f.types) {
    if (!(opts.without?.key === "types" && opts.without.value === v) && !skip("types")) {
      q.append("type", v);
    }
  }
  for (const v of f.amenities) {
    if (!(opts.without?.key === "amenities" && opts.without.value === v) && !skip("amenities")) {
      q.append("amenity", v);
    }
  }
  put("rating", f.rating);
  if (f.sort !== "recommended") put("sort", f.sort);
  if (opts.page && opts.page > 1) q.set("page", String(opts.page));
  const s = q.toString();
  return s ? `?${s}` : "";
}

/** True when any filter (not sort or page) is set. */
export function hasActiveFilters(f: HallFilters): boolean {
  return Boolean(
    f.city ||
    f.area ||
    f.date ||
    f.period ||
    f.guests ||
    f.priceMin ||
    f.priceMax ||
    f.rating ||
    f.types.length ||
    f.amenities.length,
  );
}
