import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { resolvePeriodStates, type PeriodValue } from "@/lib/halls/availability";
import { dayTypeFor, offeredPeriods, startingPrice, type PriceRow } from "@/lib/halls/pricing";
import type { HallFilters } from "@/lib/halls/search-params";
import type { Settings } from "@/server/settings/defaults";
import type { HallCardData } from "./queries";
import { getOccupancy } from "./availability";

export const HALLS_PAGE_SIZE = 12;

export type HallSearchItem = HallCardData & {
  /** The price the card shows: on the searched date if one is set, else the lowest. */
  price: number | null;
  priceOnDate: boolean;
};

export type HallSearchResult = {
  items: HallSearchItem[];
  total: number;
  page: number;
  pageCount: number;
};

function buildWhere(f: HallFilters): Prisma.HallWhereInput {
  const where: Prisma.HallWhereInput = { status: "APPROVED" };
  if (f.city) where.city = f.city;
  if (f.area) where.area = f.area;
  if (f.types.length) where.type = { in: f.types };
  if (f.amenities.length) where.amenities = { hasEvery: f.amenities };
  if (f.rating) where.ratingAvg = { gte: f.rating };
  if (f.guests) {
    where.capacityMin = { lte: f.guests };
    where.capacityMax = { gte: f.guests };
  }
  return where;
}

/**
 * Public hall search (SPEC §5.2). Only APPROVED halls. Simple filters run in
 * SQL; price, date availability and price sorting need each hall's price
 * table and calendar, so they run on the matching set here. That is fine for
 * hundreds of halls; move it into SQL if the catalogue grows past that.
 *
 * With a date: a hall matches only if the chosen period (or, without a
 * period, at least one period it offers) is free that day, honouring the
 * FULL_DAY conflict rule, and its price is the price for that day.
 */
export async function searchHalls(
  f: HallFilters,
  settings: Pick<Settings, "weekendDays" | "seasons">,
  pageSize = HALLS_PAGE_SIZE,
): Promise<HallSearchResult> {
  const where = buildWhere(f);
  // Prices are read with the same filter as a sub-query rather than through
  // the relation, which would bind every matching hall id as a parameter.
  const [hallRows, priceRows] = await Promise.all([
    prisma.hall.findMany({
      where,
      select: {
        id: true,
        slug: true,
        name: true,
        city: true,
        area: true,
        type: true,
        capacityMin: true,
        capacityMax: true,
        ratingAvg: true,
        ratingCount: true,
        featured: true,
        approvedAt: true,
        createdAt: true,
        // Cover photos are loaded for the shown page only (below): at 10,000
        // halls, loading them for every match doubled the search time.
      },
    }),
    prisma.pricing.findMany({
      where: { hall: where },
      select: { hallId: true, period: true, dayType: true, price: true },
    }),
  ]);
  const pricesByHall = new Map<string, PriceRow[]>();
  for (const p of priceRows) {
    const list = pricesByHall.get(p.hallId);
    if (list) list.push(p as PriceRow);
    else pricesByHall.set(p.hallId, [p as PriceRow]);
  }
  const halls = hallRows.map((h) => ({ ...h, pricing: pricesByHall.get(h.id) ?? [] }));

  const occupancy = f.date
    ? await getOccupancy(
        halls.map((h) => h.id),
        f.date,
        f.date,
      )
    : null;
  const dayType = f.date ? dayTypeFor(f.date, settings) : null;

  type Match = HallSearchItem & { featured: boolean; listedAt: Date };
  const matches: Match[] = [];
  for (const h of halls) {
    const rows = h.pricing as PriceRow[];
    let price: number | null;

    if (f.date && dayType && occupancy) {
      const states = resolvePeriodStates(occupancy.get(h.id)?.get(f.date) ?? []);
      const free = offeredPeriods(rows, dayType).filter(
        (o) => (!f.period || o.period === f.period) && states[o.period] === "AVAILABLE",
      );
      if (free.length === 0) continue;
      price = Math.min(...free.map((o) => o.price));
    } else {
      price = startingPrice(rows, f.period as PeriodValue | undefined);
      if (f.period && price === null) continue; // does not offer that period
    }

    const minor = (riyals: number) => riyals * 100;
    if (f.priceMin && (price === null || price < minor(f.priceMin))) continue;
    if (f.priceMax && (price === null || price > minor(f.priceMax))) continue;

    matches.push({
      id: h.id,
      slug: h.slug,
      name: h.name,
      city: h.city,
      area: h.area,
      type: h.type,
      capacityMin: h.capacityMin,
      capacityMax: h.capacityMax,
      ratingAvg: h.ratingAvg,
      ratingCount: h.ratingCount,
      coverUrl: null,
      coverAlt: h.name,
      startingPrice: startingPrice(rows),
      price,
      priceOnDate: Boolean(f.date),
      featured: h.featured,
      listedAt: h.approvedAt ?? h.createdAt,
    });
  }

  const byPrice = (dir: 1 | -1) => (a: HallSearchItem, b: HallSearchItem) => {
    if (a.price === null) return b.price === null ? 0 : 1;
    if (b.price === null) return -1;
    return (a.price - b.price) * dir;
  };
  const byRating = (a: HallSearchItem, b: HallSearchItem) =>
    b.ratingAvg - a.ratingAvg || b.ratingCount - a.ratingCount;
  const byNewest = (a: { listedAt: Date }, b: { listedAt: Date }) =>
    b.listedAt.getTime() - a.listedAt.getTime();

  const sorters: Record<HallFilters["sort"], (a: Match, b: Match) => number> = {
    recommended: (a, b) =>
      Number(b.featured) - Number(a.featured) || byRating(a, b) || byNewest(a, b),
    price_asc: (a, b) => byPrice(1)(a, b) || byRating(a, b),
    price_desc: (a, b) => byPrice(-1)(a, b) || byRating(a, b),
    rating: (a, b) => byRating(a, b) || byNewest(a, b),
    capacity: (a, b) => b.capacityMax - a.capacityMax || byRating(a, b),
    newest: byNewest,
  };
  matches.sort((a, b) => sorters[f.sort](a, b) || a.id.localeCompare(b.id));

  const total = matches.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const page = Math.min(f.page, pageCount);
  const pageMatches = matches.slice((page - 1) * pageSize, page * pageSize);
  const covers = await coverPhotos(pageMatches.map((m) => m.id));
  const items: HallSearchItem[] = pageMatches.map((m) => {
    const item: Partial<Match> = { ...m };
    delete item.featured;
    delete item.listedAt;
    const cover = covers.get(m.id);
    if (cover) {
      item.coverUrl = cover.url;
      item.coverAlt = cover.alt || m.name;
    }
    return item as HallSearchItem;
  });
  return { items, total, page, pageCount };
}

/** The first visible photo of each hall. */
async function coverPhotos(hallIds: string[]): Promise<Map<string, { url: string; alt: string }>> {
  const map = new Map<string, { url: string; alt: string }>();
  if (hallIds.length === 0) return map;
  const photos = await prisma.hallPhoto.findMany({
    where: { hallId: { in: hallIds }, status: "VISIBLE" },
    orderBy: [{ hallId: "asc" }, { order: "asc" }],
    select: { hallId: true, url: true, alt: true },
  });
  for (const p of photos) if (!map.has(p.hallId)) map.set(p.hallId, { url: p.url, alt: p.alt });
  return map;
}
