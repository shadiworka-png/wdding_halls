"use client";

import * as React from "react";
import { Check, Scale } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useCompareList } from "./compare-store";

/** C-11: adds a hall to (or removes it from) the compare list. */
export function CompareButton({
  slug,
  name,
  className,
}: {
  slug: string;
  name: string;
  className?: string;
}) {
  const { list, toggle } = useCompareList();
  const [full, setFull] = React.useState(false);
  const on = list.some((c) => c.slug === slug);
  return (
    <span className="relative z-10 inline-flex flex-col items-end gap-1">
      <button
        type="button"
        aria-pressed={on}
        onClick={() => setFull(!toggle({ slug, name }))}
        className={cn(
          "bg-surface/95 border-border hover:bg-surface focus-visible:outline-ring inline-flex h-10 items-center gap-1.5 rounded-full border px-3 text-sm font-medium shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2",
          on && "border-primary text-primary",
          className,
        )}
      >
        {on ? <Check className="size-4" aria-hidden /> : <Scale className="size-4" aria-hidden />}
        {/* Named by sr-only text, not aria-label, so the short visible word never contradicts the name. */}
        <span className="sr-only">
          {fmt(on ? t.compare.removeLabel : t.compare.addLabel, { hall: name })}
        </span>
        <span aria-hidden>{on ? t.compare.added : t.compare.add}</span>
      </button>
      {full && (
        <span role="alert" className="bg-surface text-danger rounded px-2 py-1 text-xs shadow">
          {t.compare.full}
        </span>
      )}
    </span>
  );
}
