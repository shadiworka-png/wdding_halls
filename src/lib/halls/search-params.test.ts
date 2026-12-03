import { describe, expect, it } from "vitest";
import { DEFAULT_SETTINGS } from "@/server/settings/defaults";
import {
  hallFiltersQuery,
  hasActiveFilters,
  parseHallFilters,
  searchHorizon,
  type FilterContext,
} from "./search-params";

const ctx: FilterContext = {
  cities: DEFAULT_SETTINGS.cities,
  amenities: DEFAULT_SETTINGS.amenities,
  today: "2026-12-03",
  monthsAhead: 18,
};

describe("parseHallFilters", () => {
  it("defaults to no filters", () => {
    const f = parseHallFilters({}, ctx);
    expect(f).toEqual({ types: [], amenities: [], sort: "recommended", page: 1 });
    expect(hasActiveFilters(f)).toBe(false);
  });

  it("parses every filter", () => {
    const f = parseHallFilters(
      {
        city: "الرياض",
        area: "الملقا",
        date: "2027-01-14",
        period: "EVENING",
        guests: "300",
        priceMin: "10000",
        priceMax: "40000",
        type: ["MIXED", "WOMEN"],
        amenity: ["مواقف سيارات", "جناح للعروس"],
        rating: "4",
        sort: "price_asc",
        page: "2",
      },
      ctx,
    );
    expect(f).toEqual({
      city: "الرياض",
      area: "الملقا",
      date: "2027-01-14",
      period: "EVENING",
      guests: 300,
      priceMin: 10000,
      priceMax: 40000,
      types: ["MIXED", "WOMEN"],
      amenities: ["مواقف سيارات", "جناح للعروس"],
      rating: 4,
      sort: "price_asc",
      page: 2,
    });
    expect(hasActiveFilters(f)).toBe(true);
  });

  it("drops unknown or malformed values instead of failing", () => {
    const f = parseHallFilters(
      {
        city: "مدينة غير موجودة",
        area: "حي غير موجود",
        date: "2027-02-30",
        period: "NIGHT",
        guests: "-5",
        priceMin: "abc",
        type: ["MIXED", "CASTLE"],
        amenity: "مسبح أولمبي",
        rating: "5",
        sort: "cheapest",
        page: "0",
      },
      ctx,
    );
    expect(f).toEqual({ types: ["MIXED"], amenities: [], sort: "recommended", page: 1 });
  });

  it("keeps an area only if it belongs to the chosen city", () => {
    expect(parseHallFilters({ city: "جدة", area: "الملقا" }, ctx).area).toBeUndefined();
    expect(parseHallFilters({ city: "جدة", area: "الروضة" }, ctx).area).toBe("الروضة");
    expect(parseHallFilters({ area: "الملقا" }, ctx).area).toBe("الملقا");
  });

  it("rejects past dates and dates beyond the booking horizon", () => {
    expect(parseHallFilters({ date: "2026-12-02" }, ctx).date).toBeUndefined();
    expect(parseHallFilters({ date: "2026-12-03" }, ctx).date).toBe("2026-12-03");
    expect(searchHorizon("2026-12-03", 18)).toBe("2028-06-30");
    expect(parseHallFilters({ date: "2028-06-30" }, ctx).date).toBe("2028-06-30");
    expect(parseHallFilters({ date: "2028-07-01" }, ctx).date).toBeUndefined();
  });

  it("swaps a reversed price range", () => {
    const f = parseHallFilters({ priceMin: "50000", priceMax: "20000" }, ctx);
    expect([f.priceMin, f.priceMax]).toEqual([20000, 50000]);
  });

  it("accepts comma-separated multi values", () => {
    expect(parseHallFilters({ type: "MEN,OUTDOOR" }, ctx).types).toEqual(["MEN", "OUTDOOR"]);
  });
});

describe("hallFiltersQuery", () => {
  const f = parseHallFilters(
    { city: "الرياض", guests: "200", type: ["MEN", "WOMEN"], sort: "rating", page: "3" },
    ctx,
  );

  it("round-trips through the parser", () => {
    const q = new URLSearchParams(hallFiltersQuery(f));
    const back = parseHallFilters(
      Object.fromEntries([...q.keys()].map((k) => [k, q.getAll(k)])),
      ctx,
    );
    expect(back).toEqual({ ...f, page: 1 });
  });

  it("removes one filter, or one value of a multi-value filter, and resets the page", () => {
    expect(hallFiltersQuery(f, { without: { key: "city" } })).not.toContain("city");
    const q = new URLSearchParams(hallFiltersQuery(f, { without: { key: "types", value: "MEN" } }));
    expect(q.getAll("type")).toEqual(["WOMEN"]);
    expect(q.get("page")).toBeNull();
  });

  it("adds the page when asked and leaves defaults out", () => {
    expect(hallFiltersQuery(f, { page: 2 })).toContain("page=2");
    expect(hallFiltersQuery(parseHallFilters({}, ctx))).toBe("");
  });
});
