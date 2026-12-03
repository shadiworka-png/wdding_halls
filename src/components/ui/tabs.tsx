"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

/** Minimal accessible tabs (WAI-ARIA tabs pattern, arrow keys follow RTL order). */
export function Tabs({
  tabs,
  label,
  defaultIndex = 0,
}: {
  tabs: { id: string; label: string; content: React.ReactNode }[];
  label: string;
  defaultIndex?: number;
}) {
  const [active, setActive] = React.useState(defaultIndex);
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);

  function onKeyDown(e: React.KeyboardEvent) {
    // In RTL, ArrowLeft moves to the next tab.
    const dir = e.key === "ArrowLeft" ? 1 : e.key === "ArrowRight" ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    const next = (active + dir + tabs.length) % tabs.length;
    setActive(next);
    refs.current[next]?.focus();
  }

  return (
    <div>
      <div
        role="tablist"
        aria-label={label}
        className="bg-muted mb-6 grid grid-flow-col gap-1 rounded-md p-1"
        onKeyDown={onKeyDown}
      >
        {tabs.map((tab, i) => (
          <button
            key={tab.id}
            ref={(el) => {
              refs.current[i] = el;
            }}
            role="tab"
            type="button"
            id={`tab-${tab.id}`}
            aria-selected={i === active}
            aria-controls={`panel-${tab.id}`}
            tabIndex={i === active ? 0 : -1}
            onClick={() => setActive(i)}
            className={cn(
              "rounded-sm px-3 py-2 text-sm font-medium transition-colors",
              i === active
                ? "bg-surface text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {tabs.map((tab, i) => (
        <div
          key={tab.id}
          role="tabpanel"
          id={`panel-${tab.id}`}
          aria-labelledby={`tab-${tab.id}`}
          hidden={i !== active}
        >
          {tab.content}
        </div>
      ))}
    </div>
  );
}
