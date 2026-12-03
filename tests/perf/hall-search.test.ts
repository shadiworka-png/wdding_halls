/**
 * SPEC §8 performance: "search < 1s for 10,000 halls". Fills a scratch
 * database with 10,000 approved fictional halls (6 prices and a photo each,
 * some booked and closed periods), then times the public search the /halls
 * page runs. Run with: npm run test:perf (DATABASE_URL = an empty scratch DB).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { searchHalls } from "@/server/halls/search";
import { DEFAULT_SETTINGS } from "@/server/settings/defaults";
import { addDays, todayIn } from "@/lib/dates";
import type { HallFilters } from "@/lib/halls/search-params";

const prisma = new PrismaClient();
const N = Number(process.env.PERF_HALLS ?? 10_000);
const BUDGET_MS = 1000;
const settings = DEFAULT_SETTINGS;
const date = addDays(todayIn(settings.timezone), 20);
const base: HallFilters = { types: [], amenities: [], sort: "recommended", page: 1 } as HallFilters;

beforeAll(async () => {
  const existing = await prisma.hall.count();
  if (existing >= N) return;
  if (existing > 0) throw new Error("test:perf needs an empty scratch database");
  const manager = await prisma.user.create({
    data: {
      name: "مدير اختبار الأداء",
      email: `perf-${Date.now()}@munasaba.test`,
      role: "HALL_MANAGER",
    },
  });
  const cities = DEFAULT_SETTINGS.cities;
  // Plain SQL in batches: 10,000 halls through the ORM one by one is far too slow.
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Hall" (id, "managerId", name, slug, city, area, "capacityMin", "capacityMax", type,
                        description, amenities, status, "ratingAvg", "ratingCount", "approvedAt", "updatedAt")
    SELECT 'perf' || g, '${manager.id}', 'قاعة ' || g, 'perf-hall-' || g,
           (ARRAY[${cities.map((c) => `'${c.name}'`).join(",")}])[1 + g % ${cities.length}],
           'حي ' || (g % 7), 50 + (g % 5) * 50, 300 + (g % 10) * 100,
           (ARRAY['MEN','WOMEN','MIXED','OUTDOOR'])[1 + g % 4]::"HallType",
           'وصف تجريبي', ARRAY['parking','buffet'], 'APPROVED', 3 + (g % 3), g % 40, now(), now()
    FROM generate_series(1, ${N}) g`);
  await prisma.$executeRawUnsafe(`
    INSERT INTO "Pricing" (id, "hallId", period, "dayType", price, "updatedAt")
    SELECT 'perfp' || g || p || d, 'perf' || g, p::"Period", d::"DayType", 500000 + (g % 50) * 10000, now()
    FROM generate_series(1, ${N}) g, unnest(ARRAY['MORNING','EVENING','FULL_DAY']) p,
         unnest(ARRAY['WEEKDAY','WEEKEND']) d`);
  await prisma.$executeRawUnsafe(`
    INSERT INTO "HallPhoto" (id, "hallId", url, alt, "order", "updatedAt")
    SELECT 'perfph' || g, 'perf' || g, '/files/public/perf.webp', '', 0, now() FROM generate_series(1, ${N}) g`);
  await prisma.$executeRawUnsafe(`
    INSERT INTO "CalendarSlot" (id, "hallId", date, period, state, "updatedAt")
    SELECT 'perfs' || g, 'perf' || g, DATE '${date}', 'EVENING', 'CLOSED', now()
    FROM generate_series(1, ${N}, 3) g`);
  await prisma.$executeRawUnsafe(`ANALYZE`);
});

afterAll(() => prisma.$disconnect());

async function timed(f: HallFilters) {
  await searchHalls(f, settings); // warm up
  const start = performance.now();
  const r = await searchHalls(f, settings);
  return { ms: performance.now() - start, total: r.total };
}

describe(`hall search over ${N} halls`, () => {
  const cases: [string, Partial<HallFilters>][] = [
    ["no filters", {}],
    ["city", { city: DEFAULT_SETTINGS.cities[0]!.name }],
    ["date + period", { date, period: "EVENING" }],
    [
      "date + guests + price, sorted by price",
      { date, guests: 300, priceMax: 6000, sort: "price_asc" as HallFilters["sort"] },
    ],
  ];
  for (const [name, extra] of cases) {
    it(`${name} answers within ${BUDGET_MS} ms`, async () => {
      const { ms, total } = await timed({ ...base, ...extra });
      console.log(`[perf] ${name}: ${Math.round(ms)} ms, ${total} halls`);
      expect(total).toBeGreaterThan(0);
      expect(ms).toBeLessThan(BUDGET_MS);
    });
  }
});
