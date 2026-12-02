const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";
const EASTERN_ARABIC_INDIC = "۰۱۲۳۴۵۶۷۸۹";

/** Converts Arabic-Indic digits to Western digits. */
export function toWesternDigits(input: string): string {
  return input.replace(/[٠-٩۰-۹]/g, (d) => {
    const i = ARABIC_INDIC.indexOf(d);
    return String(i >= 0 ? i : EASTERN_ARABIC_INDIC.indexOf(d));
  });
}

/**
 * Normalises a phone number for storage and lookup: Western digits, no spaces
 * or punctuation, leading "00" turned into "+". Country rules are not applied
 * yet (launch country is an open decision, see docs/DECISIONS.md D-01).
 * Returns null when the result is not a plausible phone number.
 */
export function normalizePhone(input: string): string | null {
  let s = toWesternDigits(input.trim()).replace(/[\s\-().]/g, "");
  if (s.startsWith("00")) s = `+${s.slice(2)}`;
  if (!/^\+?\d{8,15}$/.test(s)) return null;
  return s;
}
