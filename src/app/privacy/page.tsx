import type { Metadata } from "next";
import { t } from "@/lib/i18n";
import { getSettings } from "@/server/settings";
import { TextPage } from "@/components/content/text-page";

export const metadata: Metadata = { title: t.sitePages.privacy };
export const dynamic = "force-dynamic";

/** A-09: privacy policy, edited by the admin. */
export default async function PrivacyPage() {
  const { siteContent } = await getSettings();
  return <TextPage title={t.sitePages.privacy} body={siteContent.privacy} />;
}
