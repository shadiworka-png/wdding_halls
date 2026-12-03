import Link from "next/link";
import { cn } from "@/lib/utils";

/** Filter tabs that live in the URL (shareable), with an optional count each. */
export function TabLinks({
  label,
  items,
}: {
  label: string;
  items: { href: string; label: string; count?: string; active: boolean }[];
}) {
  return (
    <nav aria-label={label} className="mb-6">
      <ul className="flex flex-wrap gap-2">
        {items.map((i) => (
          <li key={i.href}>
            <Link
              href={i.href}
              aria-current={i.active ? "page" : undefined}
              className={cn(
                "focus-visible:outline-ring inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium focus-visible:outline-2",
                i.active
                  ? "border-primary bg-primary-soft text-primary"
                  : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {i.label}
              {i.count !== undefined && <span className="text-xs">({i.count})</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
