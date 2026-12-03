import type { Metadata } from "next";
import { t } from "@/lib/i18n";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { listFeaturableHalls } from "@/server/admin/content";
import { PageHeader } from "@/components/layout/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ContentForm } from "@/components/admin/settings-forms";
import { FeaturedToggle } from "@/components/admin/featured-toggle";

export const metadata: Metadata = { title: t.admin.content.title };
export const dynamic = "force-dynamic";

/** A-09: home banner, FAQ, terms, privacy and featured halls. */
export default async function AdminContentPage() {
  await requireRole(["ADMIN"]);
  const [settings, halls] = await Promise.all([getSettings(), listFeaturableHalls()]);
  const c = t.admin.content;
  return (
    <>
      <PageHeader title={c.title} subtitle={c.subtitle} />
      <div className="flex flex-col gap-6">
        <Card>
          <CardHeader>
            <CardTitle>{c.featured}</CardTitle>
            <p className="text-muted-foreground text-sm">{c.featuredHint}</p>
          </CardHeader>
          <CardContent>
            {halls.length === 0 ? (
              <p className="text-muted-foreground">{c.noHalls}</p>
            ) : (
              <ul className="divide-border divide-y">
                {halls.map((h) => (
                  <li key={h.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <span className="flex items-center gap-2">
                      <span className="font-medium">{h.name}</span>
                      <span className="text-muted-foreground text-sm">
                        {h.city}، {h.area}
                      </span>
                      {h.featured && <Badge variant="primary">{c.featuredBadge}</Badge>}
                    </span>
                    <FeaturedToggle hallId={h.id} name={h.name} featured={h.featured} />
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
        <ContentForm {...settings.siteContent} />
      </div>
    </>
  );
}
