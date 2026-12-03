import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Scale } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/format";
import { compareHref, parseCompareParam } from "@/lib/compare/compare";
import { priceFor, startingPrice, type PriceRow } from "@/lib/halls/pricing";
import { REVIEW_ASPECTS } from "@/lib/reviews/rules";
import { PERIODS } from "@/lib/validation/hall";
import { getSettings } from "@/server/settings";
import { getCompareHalls } from "@/server/halls/compare";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { Stars } from "@/components/reviews/stars";

export const metadata: Metadata = { title: t.compare.title };
export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ halls?: string | string[] }> };

/** C-11: up to three public halls side by side. Public page; the list is in the URL. */
export default async function ComparePage({ searchParams }: Props) {
  const [sp, settings] = await Promise.all([searchParams, getSettings()]);
  const slugs = parseCompareParam(sp.halls);
  const halls = await getCompareHalls(slugs);
  const { digits, currency } = settings;
  const money = (m: number | null) =>
    m === null ? t.compare.notOffered : formatMoney(m, currency, digits);
  const c = t.compare;

  if (halls.length === 0)
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <PageHeader title={c.title} subtitle={c.subtitle} />
        <EmptyState
          icon={<Scale />}
          title={c.empty}
          action={
            <Button asChild>
              <Link href="/halls">{t.favourites.browse}</Link>
            </Button>
          }
        />
      </div>
    );

  const rows: { label: string; cells: React.ReactNode[] }[] = [
    { label: c.rows.location, cells: halls.map((h) => `${h.city}، ${h.area}`) },
    { label: c.rows.type, cells: halls.map((h) => t.hallType[h.type]) },
    {
      label: c.rows.capacity,
      cells: halls.map((h) =>
        fmt(t.hall.guestsRange, {
          min: formatNumber(h.capacityMin, digits),
          max: formatNumber(h.capacityMax, digits),
        }),
      ),
    },
    {
      label: c.rows.rating,
      cells: halls.map((h) =>
        h.ratingCount > 0 ? (
          <span key={h.id} className="flex flex-col gap-0.5">
            <Stars value={h.ratingAvg} digits={digits} />
            <span className="text-muted-foreground text-xs">
              {fmt(t.reviews.basedOn, { n: formatNumber(h.ratingCount, digits) })}
            </span>
          </span>
        ) : (
          t.hall.noRating
        ),
      ),
    },
    ...REVIEW_ASPECTS.map((a) => ({
      label: t.reviews.aspects[a],
      cells: halls.map((h) =>
        h.summary.aspects[a] !== undefined
          ? fmt(t.reviews.stars, { n: formatNumber(h.summary.aspects[a]!, digits) })
          : "—",
      ),
    })),
    {
      label: c.rows.startingPrice,
      cells: halls.map((h) => (
        <span key={h.id} className="text-primary font-bold">
          {money(startingPrice(h.pricing as PriceRow[]))}
        </span>
      )),
    },
    ...PERIODS.map((p) => ({
      label: fmt(c.rows.periodPrice, { period: t.period[p] }),
      cells: halls.map((h) => money(priceFor(h.pricing as PriceRow[], p, "WEEKDAY"))),
    })),
    {
      label: c.rows.packages,
      cells: halls.map((h) =>
        h.packages.length ? h.packages.map((p) => p.name).join("، ") : c.none,
      ),
    },
    {
      label: c.rows.services,
      cells: halls.map((h) =>
        h.services.length ? h.services.map((s) => s.name).join("، ") : c.none,
      ),
    },
  ];
  const amenities = [...new Set(halls.flatMap((h) => h.amenities))].sort((a, b) =>
    a.localeCompare(b, "ar"),
  );

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <PageHeader title={c.title} subtitle={c.subtitle} />
      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] border-collapse text-sm">
          <caption className="sr-only">{c.title}</caption>
          <thead>
            <tr>
              <th scope="col" className="w-40 p-3 text-start align-bottom">
                <span className="sr-only">{c.feature}</span>
              </th>
              {halls.map((h) => (
                <th key={h.id} scope="col" className="p-3 text-start align-top">
                  <div className="flex flex-col gap-2">
                    <div className="bg-muted relative aspect-[4/3] overflow-hidden rounded-md">
                      {h.photos[0] && (
                        <Image
                          src={h.photos[0].url}
                          alt={h.photos[0].alt || h.name}
                          fill
                          sizes="(min-width: 1024px) 25vw, 40vw"
                          className="object-cover"
                        />
                      )}
                    </div>
                    <Link href={`/halls/${h.slug}`} className="text-base font-bold hover:underline">
                      {h.name}
                    </Link>
                    <div className="flex flex-wrap gap-3 text-xs font-normal">
                      <Link
                        href={`/halls/${h.slug}#calendar`}
                        className="text-primary hover:underline"
                      >
                        {c.view}
                      </Link>
                      {halls.length > 1 && (
                        <Link
                          href={compareHref(halls.filter((x) => x.id !== h.id).map((x) => x.slug))}
                          className="text-muted-foreground hover:underline"
                          aria-label={fmt(c.removeLabel, { hall: h.name })}
                        >
                          {c.remove}
                        </Link>
                      )}
                    </div>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} className="border-border border-t">
                <th scope="row" className="text-muted-foreground p-3 text-start font-medium">
                  {row.label}
                </th>
                {row.cells.map((cell, i) => (
                  <td key={halls[i]!.id} className="p-3 align-top">
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
            {amenities.length > 0 && (
              <tr className="border-border border-t">
                <th scope="colgroup" colSpan={halls.length + 1} className="bg-muted p-3 text-start">
                  {c.rows.amenities}
                </th>
              </tr>
            )}
            {amenities.map((a) => (
              <tr key={a} className="border-border border-t">
                <th scope="row" className="text-muted-foreground p-3 text-start font-medium">
                  {a}
                </th>
                {halls.map((h) => (
                  <td key={h.id} className="p-3">
                    {h.amenities.includes(a) ? (
                      <span className="text-status-available font-medium">✓ {c.yes}</span>
                    ) : (
                      <span className="text-muted-foreground">— {c.no}</span>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
