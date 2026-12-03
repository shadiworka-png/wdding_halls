"use client";

import { t } from "@/lib/i18n";
import { HALL_SORTS, type HallFilters } from "@/lib/halls/search-params";
import { NativeSelect } from "@/components/ui/native-select";

/** Sort control: a GET form carrying the current filters; submits on change. */
export function SortSelect({
  sort,
  hidden,
}: {
  sort: HallFilters["sort"];
  /** Current filters as [name, value] pairs, so sorting keeps them. */
  hidden: [string, string][];
}) {
  return (
    <form action="/halls" method="get" className="flex items-center gap-2">
      {hidden.map(([name, value], i) => (
        <input key={`${name}-${value}-${i}`} type="hidden" name={name} value={value} />
      ))}
      <label htmlFor="sort" className="text-muted-foreground shrink-0 text-sm">
        {t.halls.sort}
      </label>
      <NativeSelect
        id="sort"
        name="sort"
        defaultValue={sort}
        className="h-10 min-w-40 text-sm"
        onChange={(e) => e.currentTarget.form?.requestSubmit()}
      >
        {HALL_SORTS.map((s) => (
          <option key={s} value={s}>
            {t.halls.sorts[s]}
          </option>
        ))}
      </NativeSelect>
      <noscript>
        <button type="submit" className="text-primary text-sm underline">
          {t.halls.apply}
        </button>
      </noscript>
    </form>
  );
}
