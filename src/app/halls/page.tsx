import type { Metadata } from "next";
import { Building2 } from "lucide-react";
import { t } from "@/lib/i18n";
import { getSettings } from "@/server/settings";
import { getApprovedHalls } from "@/server/halls/queries";
import { HallCard, HallGrid } from "@/components/halls/hall-card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/layout/page-header";

export const metadata: Metadata = { title: t.halls.title };
export const dynamic = "force-dynamic";

export default async function HallsPage() {
  const [settings, halls] = await Promise.all([getSettings(), getApprovedHalls()]);
  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <PageHeader title={t.halls.title} subtitle={t.halls.subtitle} />
      <p className="bg-primary-soft text-primary mb-6 rounded-md px-4 py-3 text-sm">
        {t.halls.comingSoon}
      </p>
      {halls.length > 0 ? (
        <HallGrid>
          {halls.map((h) => (
            <HallCard key={h.id} hall={h} currency={settings.currency} digits={settings.digits} />
          ))}
        </HallGrid>
      ) : (
        <EmptyState icon={<Building2 />} title={t.home.noHalls} description={t.home.noHallsHint} />
      )}
    </div>
  );
}
