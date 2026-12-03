import type { Metadata } from "next";
import { t } from "@/lib/i18n";
import { getSettings } from "@/server/settings";

export const metadata: Metadata = { title: t.sitePages.faq };
export const dynamic = "force-dynamic";

/** A-09: frequently asked questions, edited by the admin. */
export default async function FaqPage() {
  const { siteContent } = await getSettings();
  return (
    <article className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="mb-6 text-3xl font-bold">{t.sitePages.faq}</h1>
      {siteContent.faq.length === 0 ? (
        <p className="text-muted-foreground">{t.sitePages.emptyFaq}</p>
      ) : (
        <div className="divide-border border-border bg-surface divide-y rounded-lg border">
          {siteContent.faq.map((item, i) => (
            <details key={i} className="group px-5 py-4">
              <summary className="focus-visible:outline-ring cursor-pointer font-semibold focus-visible:outline-2">
                {item.question}
              </summary>
              <p className="text-muted-foreground mt-3 leading-7 whitespace-pre-line">
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      )}
    </article>
  );
}
