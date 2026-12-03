"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

/** Section tabs of the hall dashboard. The server decides which sections a role gets. */
export function DashboardNav({
  label,
  items,
  root = "/hall-dashboard",
  rootAlso = ["/hall-dashboard/halls"],
}: {
  label: string;
  items: { href: string; label: string }[];
  /** The overview tab: active only on itself (and `rootAlso` prefixes). */
  root?: string;
  rootAlso?: string[];
}) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === root
      ? pathname === href || rootAlso.some((p) => pathname.startsWith(p))
      : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <nav aria-label={label} className="mb-8 overflow-x-auto print:hidden">
      <ul className="border-border flex min-w-max gap-1 border-b">
        {items.map((item) => {
          const active = isActive(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "focus-visible:outline-ring -mb-px inline-block border-b-2 px-4 py-2.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2",
                  active
                    ? "border-primary text-primary"
                    : "text-muted-foreground hover:text-foreground border-transparent",
                )}
              >
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
