"use client";

import { Star } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * 1–5 stars as a real radio group (keyboard: arrows; screen readers read
 * "4 نجوم"). The selected value is also written as text next to the stars.
 */
export function StarInput({
  name,
  legend,
  value,
  onChange,
  error,
}: {
  name: string;
  legend: string;
  value: number;
  onChange: (v: number) => void;
  error?: string;
}) {
  const errorId = error ? `${name}-error` : undefined;
  return (
    <fieldset className="flex flex-col gap-1.5" aria-describedby={errorId}>
      <legend className="mb-1 text-sm font-medium">{legend}</legend>
      <div className="flex items-center gap-3">
        <div className="flex gap-0.5">
          {[1, 2, 3, 4, 5].map((n) => (
            <label
              key={n}
              className="has-[:focus-visible]:outline-ring cursor-pointer rounded p-0.5 has-[:focus-visible]:outline-2"
            >
              <input
                type="radio"
                name={name}
                value={n}
                checked={value === n}
                onChange={() => onChange(n)}
                className="sr-only"
                aria-label={fmt(t.reviews.starsLabel, { n })}
              />
              <Star
                aria-hidden
                className={cn(
                  "size-7 transition-colors",
                  n <= value ? "text-gold fill-current" : "text-border",
                )}
              />
            </label>
          ))}
        </div>
        <span className="text-muted-foreground text-sm" aria-hidden>
          {value > 0 ? fmt(t.reviews.stars, { n: value }) : ""}
        </span>
      </div>
      {error && (
        <p id={errorId} className="text-danger text-sm">
          {error}
        </p>
      )}
    </fieldset>
  );
}
