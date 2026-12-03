import Link from "next/link";
import { t } from "@/lib/i18n";
import { getCurrentUser } from "@/server/auth/session";
import { signOutAction } from "@/server/auth/actions";
import { Button } from "@/components/ui/button";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { getSettings } from "@/server/settings";
import { Logo } from "./logo";
import { MobileNav } from "./mobile-nav";
import { dashboardLink, publicLinks } from "./nav-links";

export async function SiteHeader() {
  const user = await getCurrentUser();
  const dash = user ? dashboardLink(user.role) : null;
  // C-11: customers reach their saved halls from anywhere.
  const extra =
    user?.role === "CUSTOMER" ? [{ href: "/account/favourites", label: t.favourites.title }] : [];
  const { digits } = await getSettings();

  return (
    <header className="border-border bg-surface/90 sticky top-0 z-30 border-b backdrop-blur print:hidden">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
        <div className="flex items-center gap-8">
          <Logo />
          <nav aria-label={t.nav.mainNav} className="hidden md:block">
            <ul className="flex items-center gap-1">
              {publicLinks.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className="text-muted-foreground hover:bg-muted hover:text-foreground rounded-md px-3 py-2 font-medium"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
              {[...(dash ? [dash] : []), ...extra].map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className="text-muted-foreground hover:bg-muted hover:text-foreground rounded-md px-3 py-2 font-medium"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          {user && <NotificationBell userId={user.id} digits={digits} />}
          <div className="hidden items-center gap-2 md:flex">
            {user ? (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/profile">{user.name}</Link>
                </Button>
                <form action={signOutAction}>
                  <Button type="submit" variant="outline" size="sm">
                    {t.nav.signOut}
                  </Button>
                </form>
              </>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/sign-in">{t.nav.signIn}</Link>
                </Button>
                <Button asChild size="sm">
                  <Link href="/sign-up">{t.nav.signUp}</Link>
                </Button>
              </>
            )}
          </div>

          <MobileNav
            links={
              dash
                ? [...publicLinks, dash, ...extra, { href: "/profile", label: t.nav.profile }]
                : publicLinks
            }
            signedIn={!!user}
            userName={user?.name}
            signOut={signOutAction}
          />
        </div>
      </div>
    </header>
  );
}
