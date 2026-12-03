import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { formatMoney, formatNumber } from "@/lib/format";
import { idSchema } from "@/lib/validation/hall";
import { managerCanEdit, type HallStatusValue } from "@/lib/halls/status";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { DashboardError } from "@/server/hall-dashboard/access";
import { getHallCatalog } from "@/server/hall-dashboard/catalog";
import { PageHeader } from "@/components/layout/page-header";
import { CatalogManager } from "@/components/hall-dashboard/catalog-manager";

export const metadata: Metadata = { title: t.hallDashboard.catalog.title };
export const dynamic = "force-dynamic";

/** H-05: packages and add-on services of one of the manager's halls. */
export default async function HallCatalogPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireRole(["HALL_MANAGER"]);
  const id = idSchema.safeParse((await params).id);
  if (!id.success) notFound();
  const settings = await getSettings();
  const catalog = await getHallCatalog(user, id.data).catch((e) => {
    if (e instanceof DashboardError) notFound();
    throw e;
  });
  const { digits, currency } = settings;
  const c = t.hallDashboard.catalog;
  const n = (v: number) => formatNumber(v, digits);
  const base = `/hall-dashboard/halls/${catalog.hall.id}`;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href={base}
        className="text-primary inline-flex w-fit items-center gap-1 text-sm font-medium underline-offset-4 hover:underline"
      >
        <ChevronRight className="size-4" aria-hidden />
        {c.back}
      </Link>
      <PageHeader
        title={`${c.title} – ${catalog.hall.name}`}
        subtitle={c.subtitle}
        action={
          managerCanEdit(catalog.hall.status as HallStatusValue) ? (
            <Link
              href={`${base}/edit/prices`}
              className="text-primary text-sm font-medium underline-offset-4 hover:underline"
            >
              {c.pricesLink}
            </Link>
          ) : undefined
        }
      />
      <CatalogManager
        hallId={catalog.hall.id}
        currency={currency === "SAR" ? t.common.sar : currency}
        packages={catalog.packages.map((p) => ({
          id: p.id,
          name: p.name,
          description: p.description,
          price: p.price,
          priceText: formatMoney(p.price, currency, digits),
          maxGuests: p.maxGuests,
          includedItems: p.includedItems,
          active: p.active,
          guestsText: p.maxGuests ? fmt(c.upToGuests, { n: n(p.maxGuests) }) : null,
          usageText: fmt(c.usedIn, { n: n(p._count.bookings) }),
        }))}
        services={catalog.services.map((s) => ({
          id: s.id,
          name: s.name,
          priceType: s.priceType,
          price: s.price,
          priceText: formatMoney(s.price, currency, digits),
          active: s.active,
        }))}
      />
    </div>
  );
}
