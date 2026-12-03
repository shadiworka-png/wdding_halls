"use client";

import Link from "next/link";
import { X } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { compareHref } from "@/lib/compare/compare";
import { Button } from "@/components/ui/button";
import { useCompareList } from "./compare-store";

/** A bar at the bottom of the screen while halls are picked for comparison. */
export function CompareTray() {
  const { list, clear, remove } = useCompareList();
  if (list.length === 0) return null;
  return (
    <aside
      aria-label={fmt(t.compare.tray, { n: list.length })}
      className="border-border bg-surface fixed inset-x-0 bottom-0 z-40 border-t shadow-[0_-4px_16px_rgb(0_0_0/0.08)] print:hidden"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
        <span className="font-semibold">{fmt(t.compare.tray, { n: list.length })}</span>
        <ul className="flex flex-1 flex-wrap gap-2">
          {list.map((c) => (
            <li
              key={c.slug}
              className="bg-muted flex items-center gap-1 rounded-full py-1 ps-3 pe-1 text-sm"
            >
              {c.name}
              <button
                type="button"
                onClick={() => remove(c.slug)}
                aria-label={fmt(t.compare.removeLabel, { hall: c.name })}
                className="hover:bg-surface focus-visible:outline-ring rounded-full p-1 focus-visible:outline-2"
              >
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <Button size="sm" variant="ghost" onClick={clear}>
            {t.compare.clear}
          </Button>
          {list.length >= 2 ? (
            <Button asChild size="sm">
              <Link href={compareHref(list.map((c) => c.slug))}>{t.compare.open}</Link>
            </Button>
          ) : (
            <span className="text-muted-foreground self-center text-sm">{t.compare.needTwo}</span>
          )}
        </div>
      </div>
    </aside>
  );
}
