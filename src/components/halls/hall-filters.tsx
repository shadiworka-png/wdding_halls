"use client";

import * as React from "react";
import Link from "next/link";
import { SlidersHorizontal } from "lucide-react";
import { t, fmt } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { HALL_TYPES, PERIODS } from "@/lib/validation/hall";
import type { HallFilters } from "@/lib/halls/search-params";
import type { CityConfig } from "@/server/settings/defaults";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";

/**
 * Search filters as a plain GET form: the URL holds every filter, so results
 * are shareable and the form works without JavaScript (the mobile toggle and
 * the city -> area narrowing are enhancements).
 */
export function HallFiltersForm({
  filters,
  cities,
  amenities,
  minDate,
  maxDate,
}: {
  filters: HallFilters;
  cities: CityConfig[];
  amenities: string[];
  minDate: string;
  maxDate: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [city, setCity] = React.useState(filters.city ?? "");
  const areaGroups = city ? cities.filter((c) => c.name === city) : cities;
  const panelId = "hall-filters-panel";

  return (
    <div>
      <Button
        type="button"
        variant="outline"
        className="w-full lg:hidden"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
      >
        <SlidersHorizontal aria-hidden />
        {t.halls.showFilters}
      </Button>
      <form
        id={panelId}
        action="/halls"
        method="get"
        role="search"
        aria-label={t.halls.filtersTitle}
        onSubmit={(e) => {
          // Keep the shared URL short: leave empty fields out of the query.
          for (const el of Array.from(e.currentTarget.elements)) {
            const field = el as HTMLInputElement;
            if (field.name && field.value === "") field.disabled = true;
          }
        }}
        className={cn(
          "border-border bg-surface mt-3 flex-col gap-5 rounded-lg border p-5 lg:mt-0 lg:flex",
          open ? "flex" : "hidden",
        )}
      >
        <h2 className="text-lg font-semibold">{t.halls.filtersTitle}</h2>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="f-city" className="text-sm font-medium">
            {t.halls.city}
          </label>
          <NativeSelect
            id="f-city"
            name="city"
            value={city}
            onChange={(e) => setCity(e.target.value)}
          >
            <option value="">{t.halls.anyCity}</option>
            {cities.map((c) => (
              <option key={c.name} value={c.name}>
                {c.name}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="f-area" className="text-sm font-medium">
            {t.halls.area}
          </label>
          <NativeSelect id="f-area" name="area" defaultValue={filters.area ?? ""} key={city}>
            <option value="">{t.halls.anyArea}</option>
            {areaGroups.map((c) => (
              <optgroup key={c.name} label={c.name}>
                {c.areas.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </optgroup>
            ))}
          </NativeSelect>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="f-date" className="text-sm font-medium">
            {t.halls.date}
          </label>
          <Input
            id="f-date"
            name="date"
            type="date"
            min={minDate}
            max={maxDate}
            defaultValue={filters.date ?? ""}
            aria-describedby="f-date-hint"
          />
          <p id="f-date-hint" className="text-muted-foreground text-xs">
            {t.halls.dateHint}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="f-period" className="text-sm font-medium">
            {t.halls.period}
          </label>
          <NativeSelect id="f-period" name="period" defaultValue={filters.period ?? ""}>
            <option value="">{t.halls.anyPeriod}</option>
            {PERIODS.map((p) => (
              <option key={p} value={p}>
                {t.period[p]}
              </option>
            ))}
          </NativeSelect>
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="f-guests" className="text-sm font-medium">
            {t.halls.guests}
          </label>
          <Input
            id="f-guests"
            name="guests"
            type="number"
            inputMode="numeric"
            min={1}
            placeholder={t.halls.guestsPlaceholder}
            defaultValue={filters.guests ?? ""}
          />
        </div>

        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1.5 text-sm font-medium">{t.halls.price}</legend>
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1">
              <label htmlFor="f-price-min" className="text-muted-foreground text-xs">
                {t.halls.priceMin}
              </label>
              <Input
                id="f-price-min"
                name="priceMin"
                type="number"
                inputMode="numeric"
                min={0}
                step={500}
                defaultValue={filters.priceMin ?? ""}
              />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="f-price-max" className="text-muted-foreground text-xs">
                {t.halls.priceMax}
              </label>
              <Input
                id="f-price-max"
                name="priceMax"
                type="number"
                inputMode="numeric"
                min={0}
                step={500}
                defaultValue={filters.priceMax ?? ""}
              />
            </div>
          </div>
          <p className="text-muted-foreground text-xs">{t.halls.priceHint}</p>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t.halls.type}</legend>
          <div className="grid grid-cols-2 gap-2">
            {HALL_TYPES.map((type) => (
              <label key={type} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="type"
                  value={type}
                  defaultChecked={filters.types.includes(type)}
                  className="accent-primary size-4"
                />
                {t.hallType[type]}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t.halls.rating}</legend>
          <div className="flex flex-col gap-2">
            {(["", "3", "4"] as const).map((r) => (
              <label key={r || "any"} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="rating"
                  value={r}
                  defaultChecked={String(filters.rating ?? "") === r}
                  className="accent-primary size-4"
                />
                {r ? fmt(t.halls.ratingAtLeast, { n: r }) : t.halls.anyRating}
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <legend className="mb-2 text-sm font-medium">{t.halls.amenities}</legend>
          <div className="flex max-h-56 flex-col gap-2 overflow-y-auto pe-1">
            {amenities.map((a) => (
              <label key={a} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="amenity"
                  value={a}
                  defaultChecked={filters.amenities.includes(a)}
                  className="accent-primary size-4"
                />
                {a}
              </label>
            ))}
          </div>
        </fieldset>

        {filters.sort !== "recommended" && <input type="hidden" name="sort" value={filters.sort} />}

        <div className="flex items-center gap-3">
          <Button type="submit" className="flex-1">
            {t.halls.apply}
          </Button>
          <Button asChild variant="ghost">
            <Link href="/halls">{t.halls.clearAll}</Link>
          </Button>
        </div>
      </form>
    </div>
  );
}
