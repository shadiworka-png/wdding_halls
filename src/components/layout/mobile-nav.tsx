"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu } from "lucide-react";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { NavLink } from "./nav-links";

export function MobileNav({
  links,
  signedIn,
  userName,
  signOut,
}: {
  links: NavLink[];
  signedIn: boolean;
  userName?: string;
  signOut: () => Promise<void>;
}) {
  const [open, setOpen] = React.useState(false);
  const pathname = usePathname();
  React.useEffect(() => setOpen(false), [pathname]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="md:hidden" aria-label={t.nav.openMenu}>
          <Menu className="size-6" aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent side="start" aria-describedby={undefined}>
        <DialogTitle className="text-primary text-2xl">{t.app.name}</DialogTitle>
        {userName && <p className="text-muted-foreground">{userName}</p>}
        <nav aria-label={t.nav.mainNav}>
          <ul className="flex flex-col gap-1">
            {links.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={pathname === l.href ? "page" : undefined}
                  className={cn(
                    "hover:bg-muted block rounded-md px-3 py-3 text-lg font-medium",
                    pathname === l.href && "bg-primary-soft text-primary",
                  )}
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="border-border mt-auto flex flex-col gap-2 border-t pt-4">
          {signedIn ? (
            <form action={signOut}>
              <Button type="submit" variant="outline" className="w-full">
                {t.nav.signOut}
              </Button>
            </form>
          ) : (
            <>
              <Button asChild>
                <Link href="/sign-up">{t.nav.signUp}</Link>
              </Button>
              <Button asChild variant="outline">
                <Link href="/sign-in">{t.nav.signIn}</Link>
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
