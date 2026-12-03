/**
 * Phase 3 rules against a real database:
 *  - only APPROVED halls are searchable or have a public page;
 *  - capacity, price, type and amenity filters;
 *  - date + period availability with the FULL_DAY conflict rule, from both
 *    calendar blocks and active bookings (expired / cancelled ones free the slot);
 *  - price on a date uses the day type; sorting by that price.
 * Run with: npm run test:db  (needs DATABASE_URL and migrations applied)
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient, type HallStatus, type Period } from "@prisma/client";
import { parseIsoDate } from "@/lib/dates";
import { resolvePeriodStates } from "@/lib/halls/availability";
import type { HallFilters } from "@/lib/halls/search-params";
import { searchHalls } from "@/server/halls/search";
import { getPublicHall } from "@/server/halls/queries";
import { getOccupancy } from "@/server/halls/availability";

const prisma = new PrismaClient();
const rules = { weekendDays: [4, 5], seasons: [] };
const suffix = Date.now();
// A city no seeded hall uses, so these tests only see their own halls.
const CITY = `مدينة-اختبار-${suffix}`;
const WEDNESDAY = "2030-01-09";
const THURSDAY = "2030-01-10";
const SAR = 100;

let managerId = "";
let customerId = "";
const ids: Record<string, string> = {};

const filters = (f: Partial<HallFilters> = {}): HallFilters => ({
  city: CITY,
  types: [],
  amenities: [],
  sort: "recommended",
  page: 1,
  ...f,
});
const names = async (f: Partial<HallFilters> = {}) =>
  (await searchHalls(filters(f), rules)).items.map((h) => h.name);

async function hall(
  key: string,
  opts: {
    status?: HallStatus;
    capacity?: [number, number];
    eveningWeekday?: number;
    eveningWeekend?: number;
    fullDay?: number;
    type?: "MEN" | "WOMEN" | "MIXED" | "OUTDOOR";
    amenities?: string[];
    rating?: number;
  } = {},
) {
  const h = await prisma.hall.create({
    data: {
      managerId,
      name: key,
      slug: `p3-${key}-${suffix}`,
      city: CITY,
      area: "حي",
      capacityMin: opts.capacity?.[0] ?? 100,
      capacityMax: opts.capacity?.[1] ?? 500,
      type: opts.type ?? "MIXED",
      description: "قاعة اختبار وهمية لاختبارات المرحلة الثالثة.",
      amenities: opts.amenities ?? [],
      status: opts.status ?? "APPROVED",
      ratingAvg: opts.rating ?? 0,
      ratingCount: opts.rating ? 10 : 0,
      pricing: {
        create: [
          { period: "MORNING", dayType: "WEEKDAY", price: 8000 * SAR },
          { period: "EVENING", dayType: "WEEKDAY", price: (opts.eveningWeekday ?? 20000) * SAR },
          { period: "EVENING", dayType: "WEEKEND", price: (opts.eveningWeekend ?? 25000) * SAR },
          { period: "FULL_DAY", dayType: "WEEKDAY", price: (opts.fullDay ?? 30000) * SAR },
        ],
      },
    },
  });
  ids[key] = h.id;
  return h;
}

let code = 0;
async function booking(hallKey: string, date: string, period: Period, status: string) {
  code += 1;
  return prisma.booking.create({
    data: {
      code: `P3-${suffix}-${code}`,
      customerId,
      hallId: ids[hallKey]!,
      date: parseIsoDate(date)!,
      period,
      guests: 200,
      hallPrice: 10_000,
      total: 10_000,
      depositPercent: 25,
      commissionPercent: 10,
      depositAmount: 2_500,
      balanceAmount: 7_500,
      currency: "SAR",
      status: status as never,
    },
  });
}

beforeAll(async () => {
  managerId = (
    await prisma.user.create({
      data: {
        name: "p3 manager",
        email: `p3-manager-${suffix}@munasaba.test`,
        role: "HALL_MANAGER",
      },
    })
  ).id;
  customerId = (
    await prisma.user.create({
      data: { name: "p3 customer", email: `p3-customer-${suffix}@munasaba.test`, role: "CUSTOMER" },
    })
  ).id;

  await hall("approved-small", {
    capacity: [50, 200],
    eveningWeekday: 12000,
    type: "WOMEN",
    rating: 4.5,
  });
  await hall("approved-large", {
    capacity: [300, 1000],
    eveningWeekday: 40000,
    eveningWeekend: 50000,
    amenities: ["مواقف سيارات", "جناح للعروس"],
    rating: 3.5,
  });
  await hall("approved-mid", {
    capacity: [100, 600],
    eveningWeekday: 22000,
    eveningWeekend: 23000,
  });
  for (const status of ["UNDER_REVIEW", "SUSPENDED", "HIDDEN", "REJECTED", "DRAFT"] as const) {
    await hall(`not-public-${status}`, { status });
  }
});

afterAll(async () => {
  const hallIds = Object.values(ids);
  await prisma.calendarSlot.deleteMany({ where: { hallId: { in: hallIds } } });
  await prisma.booking.deleteMany({ where: { hallId: { in: hallIds } } });
  await prisma.hall.deleteMany({ where: { id: { in: hallIds } } });
  await prisma.user.deleteMany({ where: { id: { in: [managerId, customerId] } } });
  await prisma.$disconnect();
});

describe("public visibility", () => {
  it("search returns only APPROVED halls", async () => {
    expect((await names()).sort()).toEqual(["approved-large", "approved-mid", "approved-small"]);
  });

  it("a hall page exists only for an APPROVED hall", async () => {
    expect(await getPublicHall(`p3-approved-mid-${suffix}`)).not.toBeNull();
    for (const status of ["UNDER_REVIEW", "SUSPENDED", "HIDDEN", "REJECTED", "DRAFT"]) {
      expect(await getPublicHall(`p3-not-public-${status}-${suffix}`)).toBeNull();
    }
  });
});

describe("filters", () => {
  it("guests must fit between the hall's minimum and maximum", async () => {
    expect((await names({ guests: 150 })).sort()).toEqual(["approved-mid", "approved-small"]);
    expect(await names({ guests: 800 })).toEqual(["approved-large"]);
    expect(await names({ guests: 2000 })).toEqual([]);
  });

  it("type, amenities and rating", async () => {
    expect(await names({ types: ["WOMEN"] })).toEqual(["approved-small"]);
    expect(await names({ amenities: ["مواقف سيارات", "جناح للعروس"] })).toEqual(["approved-large"]);
    expect(await names({ amenities: ["مواقف سيارات", "كوشة"] })).toEqual([]);
    expect(await names({ rating: 4 })).toEqual(["approved-small"]);
  });

  it("price range without a date uses the lowest price of the period", async () => {
    expect((await names({ period: "EVENING", priceMax: 25000 })).sort()).toEqual([
      "approved-mid",
      "approved-small",
    ]);
    expect(await names({ period: "EVENING", priceMin: 30000 })).toEqual(["approved-large"]);
  });

  it("price on a date uses that day's type (Thursday = weekend)", async () => {
    // approved-small has no weekend override, so the default weekend price (25000) applies.
    expect((await names({ date: WEDNESDAY, period: "EVENING", priceMax: 22000 })).sort()).toEqual([
      "approved-mid",
      "approved-small",
    ]);
    expect(await names({ date: THURSDAY, period: "EVENING", priceMax: 24000 })).toEqual([
      "approved-mid",
    ]);
  });

  it("sorts by price, cheapest or dearest first", async () => {
    expect(await names({ period: "EVENING", sort: "price_asc" })).toEqual([
      "approved-small",
      "approved-mid",
      "approved-large",
    ]);
    expect((await names({ period: "EVENING", sort: "price_desc" }))[0]).toBe("approved-large");
    expect((await names({ sort: "capacity" }))[0]).toBe("approved-large");
  });

  it("paginates", async () => {
    const r = await searchHalls(filters({ sort: "price_asc", page: 2 }), rules, 2);
    expect(r).toMatchObject({ total: 3, page: 2, pageCount: 2 });
    expect(r.items).toHaveLength(1);
  });
});

describe("date availability", () => {
  const day = "2030-02-05"; // a Tuesday

  beforeAll(async () => {
    // approved-small: FULL_DAY confirmed -> nothing free that day.
    await booking("approved-small", day, "FULL_DAY", "CONFIRMED");
    // approved-mid: MORNING closed by the hall -> EVENING still free, FULL_DAY not.
    await prisma.calendarSlot.create({
      data: {
        hallId: ids["approved-mid"]!,
        date: parseIsoDate(day)!,
        period: "MORNING",
        state: "CLOSED",
      },
    });
    // approved-large: an expired and a cancelled booking do not hold the slot.
    await booking("approved-large", day, "EVENING", "EXPIRED");
    await booking("approved-large", day, "EVENING", "CANCELLED");
  });

  it("merges calendar blocks and active bookings", async () => {
    const occ = await getOccupancy(Object.values(ids), day, day);
    expect(resolvePeriodStates(occ.get(ids["approved-small"]!)?.get(day) ?? [])).toEqual({
      MORNING: "BOOKED",
      EVENING: "BOOKED",
      FULL_DAY: "BOOKED",
    });
    expect(resolvePeriodStates(occ.get(ids["approved-mid"]!)?.get(day) ?? []).FULL_DAY).toBe(
      "CLOSED",
    );
    expect(occ.get(ids["approved-large"]!)).toBeUndefined();
  });

  it("a FULL_DAY booking hides the hall for every period", async () => {
    for (const period of ["MORNING", "EVENING", "FULL_DAY"] as const) {
      expect(await names({ date: day, period })).not.toContain("approved-small");
    }
    expect(await names({ date: day })).not.toContain("approved-small");
  });

  it("a MORNING block leaves EVENING bookable but not FULL_DAY", async () => {
    expect(await names({ date: day, period: "EVENING" })).toContain("approved-mid");
    expect(await names({ date: day, period: "MORNING" })).not.toContain("approved-mid");
    expect(await names({ date: day, period: "FULL_DAY" })).not.toContain("approved-mid");
    expect(await names({ date: day })).toContain("approved-mid");
  });

  it("expired and cancelled bookings free the slot", async () => {
    expect(await names({ date: day, period: "EVENING" })).toContain("approved-large");
  });

  it("a pending (awaiting payment) booking holds the slot", async () => {
    const other = "2030-02-06";
    await booking("approved-large", other, "EVENING", "AWAITING_PAYMENT");
    expect(await names({ date: other, period: "EVENING" })).not.toContain("approved-large");
    expect(await names({ date: other, period: "FULL_DAY" })).not.toContain("approved-large");
    expect(await names({ date: other, period: "MORNING" })).toContain("approved-large");
  });

  it("the card price on a date is the cheapest free period that day", async () => {
    const r = await searchHalls(filters({ date: day }), rules);
    const mid = r.items.find((h) => h.name === "approved-mid")!;
    // MORNING (8000) is closed, so the cheapest free period is EVENING.
    expect(mid.price).toBe(22000 * SAR);
    expect(mid.priceOnDate).toBe(true);
  });
});
