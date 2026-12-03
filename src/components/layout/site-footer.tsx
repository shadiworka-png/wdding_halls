import Link from "next/link";
import { t } from "@/lib/i18n";
import { Logo } from "./logo";

export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <footer className="border-border bg-surface border-t print:hidden">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 md:grid-cols-3">
        <div className="flex flex-col gap-3">
          <Logo />
          <p className="text-muted-foreground text-sm">{t.footer.about}</p>
        </div>
        <nav aria-label={t.footer.links}>
          <h2 className="mb-3 font-semibold">{t.footer.links}</h2>
          <ul className="text-muted-foreground flex flex-col gap-2 text-sm">
            <li>
              <Link className="hover:text-foreground" href="/">
                {t.nav.home}
              </Link>
            </li>
            <li>
              <Link className="hover:text-foreground" href="/halls">
                {t.nav.halls}
              </Link>
            </li>
            <li>
              <Link className="hover:text-foreground" href="/sign-in">
                {t.nav.signIn}
              </Link>
            </li>
            <li>
              <Link className="hover:text-foreground" href="/faq">
                {t.sitePages.faq}
              </Link>
            </li>
            <li>
              <Link className="hover:text-foreground" href="/terms">
                {t.sitePages.terms}
              </Link>
            </li>
            <li>
              <Link className="hover:text-foreground" href="/privacy">
                {t.sitePages.privacy}
              </Link>
            </li>
          </ul>
        </nav>
        <div>
          <h2 className="mb-3 font-semibold">{t.footer.forHalls}</h2>
          <Link
            className="text-primary text-sm font-medium hover:underline"
            href="/sign-up?type=hall"
          >
            {t.footer.listYourHall}
          </Link>
        </div>
      </div>
      <div className="border-border text-muted-foreground border-t py-4 text-center text-sm">
        © {year} {t.app.name}. {t.footer.rights}.
      </div>
    </footer>
  );
}
