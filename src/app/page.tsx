import Link from "next/link";
import { CalendarCheck, ShieldCheck, Sparkles, Building2 } from "lucide-react";
import { t } from "@/lib/i18n";
import { getSettings } from "@/server/settings";
import { getFeaturedHalls } from "@/server/halls/queries";
import { HallCard, HallGrid } from "@/components/halls/hall-card";
import { SearchBar } from "@/components/halls/search-bar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export const dynamic = "force-dynamic";

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const accountDeleted = (await searchParams).accountDeleted === "1";
  const [settings, featured] = await Promise.all([getSettings(), getFeaturedHalls(6)]);

  const steps = [
    { icon: CalendarCheck, title: t.home.how1Title, body: t.home.how1Body },
    { icon: ShieldCheck, title: t.home.how2Title, body: t.home.how2Body },
    { icon: Sparkles, title: t.home.how3Title, body: t.home.how3Body },
  ];

  return (
    <>
      {accountDeleted && (
        <p role="status" className="bg-primary-soft text-primary px-4 py-3 text-center text-sm">
          {t.privacyCenter.deletedNotice}
        </p>
      )}
      <section className="from-primary relative isolate overflow-hidden bg-gradient-to-b to-[#4a1a30] text-white">
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 -z-10 opacity-20 [background:radial-gradient(circle_at_20%_20%,#b08d57_0,transparent_40%),radial-gradient(circle_at_80%_0,#fff_0,transparent_35%)]"
        />
        <div className="mx-auto flex max-w-6xl flex-col gap-8 px-4 pt-16 pb-20 sm:pt-24">
          <div className="max-w-2xl">
            <h1 className="text-4xl leading-tight font-bold sm:text-5xl">
              {settings.siteContent.bannerTitle || t.home.heroTitle}
            </h1>
            <p className="mt-4 text-lg text-white/85">
              {settings.siteContent.bannerSubtitle || t.home.heroSubtitle}
            </p>
          </div>
          <div className="text-foreground">
            <SearchBar cities={settings.cities.map((c) => c.name)} />
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-4 py-16" aria-labelledby="featured-title">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 id="featured-title" className="text-3xl font-bold">
              {t.home.featuredTitle}
            </h2>
            <p className="text-muted-foreground mt-1">{t.home.featuredSubtitle}</p>
          </div>
          <Button asChild variant="outline">
            <Link href="/halls">{t.home.viewAll}</Link>
          </Button>
        </div>
        {featured.length > 0 ? (
          <HallGrid>
            {featured.map((h) => (
              <HallCard key={h.id} hall={h} currency={settings.currency} digits={settings.digits} />
            ))}
          </HallGrid>
        ) : (
          <EmptyState
            icon={<Building2 />}
            title={t.home.noHalls}
            description={t.home.noHallsHint}
          />
        )}
      </section>

      <section className="bg-surface border-border border-y" aria-labelledby="how-title">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <h2 id="how-title" className="mb-10 text-center text-3xl font-bold">
            {t.home.howTitle}
          </h2>
          <ol className="grid gap-8 md:grid-cols-3">
            {steps.map(({ icon: Icon, title, body }) => (
              <li key={title} className="flex flex-col items-center gap-3 text-center">
                <span className="bg-primary-soft text-primary flex size-14 items-center justify-center rounded-full">
                  <Icon className="size-7" aria-hidden />
                </span>
                <h3 className="text-xl font-semibold">{title}</h3>
                <p className="text-muted-foreground max-w-xs">{body}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  );
}
