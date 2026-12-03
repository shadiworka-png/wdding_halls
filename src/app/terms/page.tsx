import type { Metadata } from "next";
import { t } from "@/lib/i18n";
import { getSettings } from "@/server/settings";
import { TextPage } from "@/components/content/text-page";

export const metadata: Metadata = { title: t.sitePages.terms };
export const dynamic = "force-dynamic";

/** A-09: terms and conditions, edited by the admin. */
export default async function TermsPage() {
  const { siteContent } = await getSettings();
  return <TextPage title={t.sitePages.terms} body={siteContent.terms} />;
}
