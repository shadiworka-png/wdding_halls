"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Heart } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { setFavouriteAction } from "@/server/engagement/actions";

/**
 * C-11: save / unsave a hall. Customers toggle in place (optimistic, rolled
 * back on error); visitors are sent to sign in and come back. Hidden for
 * other roles (the server refuses them anyway).
 */
export function FavouriteButton({
  hallId,
  hallName,
  initial,
  mode,
  className,
}: {
  hallId: string;
  hallName: string;
  initial: boolean;
  mode: "customer" | "visitor";
  className?: string;
}) {
  const [on, setOn] = React.useState(initial);
  const [pending, startTransition] = React.useTransition();
  const pathname = usePathname();
  const base = cn(
    "bg-surface/95 text-foreground hover:bg-surface focus-visible:outline-ring relative z-10 inline-flex size-10 items-center justify-center rounded-full border border-border shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2",
    className,
  );
  if (mode === "visitor")
    return (
      <Link
        href={`/sign-in?callbackUrl=${encodeURIComponent(pathname)}`}
        className={base}
        aria-label={fmt(t.favourites.signIn, { hall: hallName })}
        title={fmt(t.favourites.signIn, { hall: hallName })}
      >
        <Heart className="size-5" aria-hidden />
      </Link>
    );
  const label = fmt(on ? t.favourites.remove : t.favourites.add, { hall: hallName });
  return (
    <button
      type="button"
      className={base}
      aria-pressed={on}
      aria-label={label}
      title={label}
      disabled={pending}
      onClick={() => {
        const next = !on;
        setOn(next);
        startTransition(async () => {
          try {
            const r = await setFavouriteAction({ hallId, on: next });
            if (!r.ok) setOn(!next);
          } catch {
            setOn(!next);
          }
        });
      }}
    >
      <Heart className={cn("size-5", on && "text-primary fill-current")} aria-hidden />
    </button>
  );
}
