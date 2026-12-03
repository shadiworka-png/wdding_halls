import Link from "next/link";
import { fmt, t } from "@/lib/i18n";
import { formatNumber, type DigitStyle } from "@/lib/format";

/** Previous / next links that keep the other URL filters. */
export function Pager({
  page,
  pages,
  hrefFor,
  digits,
}: {
  page: number;
  pages: number;
  hrefFor: (page: number) => string;
  digits: DigitStyle;
}) {
  if (pages <= 1) return null;
  const c = t.admin.common;
  return (
    <nav aria-label={c.pageOf} className="mt-6 flex items-center justify-between gap-4 text-sm">
      {page > 1 ? (
        <Link href={hrefFor(page - 1)} className="text-primary font-medium hover:underline">
          {c.prev}
        </Link>
      ) : (
        <span />
      )}
      <span className="text-muted-foreground">
        {fmt(c.pageOf, { page: formatNumber(page, digits), pages: formatNumber(pages, digits) })}
      </span>
      {page < pages ? (
        <Link href={hrefFor(page + 1)} className="text-primary font-medium hover:underline">
          {c.next}
        </Link>
      ) : (
        <span />
      )}
    </nav>
  );
}

/** Builds a query string from the non-empty values. */
export function query(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params))
    if (v !== undefined && v !== "") sp.set(k, String(v));
  const s = sp.toString();
  return s ? `?${s}` : "";
}
