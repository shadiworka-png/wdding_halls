import type { Metadata } from "next";
import Link from "next/link";
import { Heart } from "lucide-react";
import { t } from "@/lib/i18n";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { listFavourites } from "@/server/favourites/service";
import { PageHeader } from "@/components/layout/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { HallCard, HallGrid } from "@/components/halls/hall-card";
import { HallCardActions } from "@/components/engagement/hall-card-actions";
import { CompareTray } from "@/components/compare/compare-tray";

export const metadata: Metadata = { title: t.favourites.title };
export const dynamic = "force-dynamic";

/** C-11: the customer's saved halls; pick up to 3 to compare. */
export default async function FavouritesPage() {
  const user = await requireRole(["CUSTOMER"]);
  const [settings, halls] = await Promise.all([getSettings(), listFavourites(user.id)]);
  return (
    <>
      <PageHeader title={t.favourites.title} subtitle={t.favourites.subtitle} />
      {halls.length === 0 ? (
        <EmptyState
          icon={<Heart />}
          title={t.favourites.empty}
          action={
            <Button asChild>
              <Link href="/halls">{t.favourites.browse}</Link>
            </Button>
          }
        />
      ) : (
        <HallGrid>
          {halls.map((h) => (
            <HallCard
              key={h.id}
              hall={h}
              currency={settings.currency}
              digits={settings.digits}
              actions={<HallCardActions hall={h} viewer={user} favourite />}
            />
          ))}
        </HallGrid>
      )}
      <CompareTray />
    </>
  );
}
