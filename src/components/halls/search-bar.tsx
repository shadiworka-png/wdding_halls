"use client";

import { Search } from "lucide-react";
import { t } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** Home search bar. Submits a GET to /halls; real filtering arrives in Phase 3. */
export function SearchBar({ cities }: { cities: string[] }) {
  return (
    <form
      action="/halls"
      method="get"
      role="search"
      aria-label={t.home.searchTitle}
      className="bg-surface grid gap-3 rounded-xl p-4 shadow-xl sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_auto] lg:items-end"
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="search-city" className="text-sm font-medium">
          {t.home.city}
        </label>
        <Select name="city">
          <SelectTrigger id="search-city">
            <SelectValue placeholder={t.home.anyCity} />
          </SelectTrigger>
          <SelectContent>
            {cities.map((c) => (
              <SelectItem key={c} value={c}>
                {c}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="search-date" className="text-sm font-medium">
          {t.home.date}
        </label>
        <Input id="search-date" name="date" type="date" />
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor="search-guests" className="text-sm font-medium">
          {t.home.guests}
        </label>
        <Input
          id="search-guests"
          name="guests"
          type="number"
          min={1}
          inputMode="numeric"
          placeholder={t.home.guestsPlaceholder}
        />
      </div>
      <Button type="submit" size="lg" className="sm:col-span-2 lg:col-span-1">
        <Search aria-hidden />
        {t.home.search}
      </Button>
    </form>
  );
}
