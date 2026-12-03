/**
 * Hall comparison (C-11): up to MAX_COMPARE halls side by side. The list
 * lives in the URL (/compare?halls=a,b,c) so it can be shared, and in the
 * browser while the customer is browsing. Pure helpers.
 */
export const MAX_COMPARE = 3;

const SLUG = /^[\p{L}\p{N}-]{1,120}$/u;

/** Parses "?halls=a,b,c": unique, valid slugs, at most MAX_COMPARE. */
export function parseCompareParam(value: string | string[] | undefined | null): string[] {
  const raw = Array.isArray(value) ? value.join(",") : (value ?? "");
  const out: string[] = [];
  for (const part of raw.split(",")) {
    let slug = part.trim();
    try {
      slug = decodeURIComponent(slug);
    } catch {
      continue;
    }
    if (!SLUG.test(slug) || out.includes(slug)) continue;
    out.push(slug);
    if (out.length === MAX_COMPARE) break;
  }
  return out;
}

export function compareHref(slugs: string[]): string {
  return `/compare?halls=${slugs.map(encodeURIComponent).join(",")}`;
}

export type ToggleResult = { list: string[]; full: boolean };

/** Adds or removes a hall; refuses to add a fourth (full = true, list unchanged). */
export function toggleCompare(list: string[], slug: string, max = MAX_COMPARE): ToggleResult {
  if (list.includes(slug)) return { list: list.filter((s) => s !== slug), full: false };
  if (list.length >= max) return { list, full: true };
  return { list: [...list, slug], full: false };
}
