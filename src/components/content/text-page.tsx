import { t } from "@/lib/i18n";

/** A plain-text content page (terms, privacy): blank lines start a new paragraph. */
export function TextPage({ title, body }: { title: string; body: string }) {
  const paragraphs = body
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  return (
    <article className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="mb-6 text-3xl font-bold">{title}</h1>
      {paragraphs.length === 0 ? (
        <p className="text-muted-foreground">{t.sitePages.emptyPage}</p>
      ) : (
        <div className="flex flex-col gap-4 leading-8">
          {paragraphs.map((p, i) => (
            <p key={i} className="whitespace-pre-line">
              {p}
            </p>
          ))}
        </div>
      )}
    </article>
  );
}
