/**
 * Money and date formatting. Currency and digit style come from settings
 * (never hard-coded); amounts are integers in minor units.
 */
export type DigitStyle = "latn" | "arab";

export function formatMoney(minor: number, currency: string, digits: DigitStyle = "latn"): string {
  return new Intl.NumberFormat(`ar-u-nu-${digits}`, {
    style: "currency",
    currency,
    maximumFractionDigits: minor % 100 === 0 ? 0 : 2,
    minimumFractionDigits: minor % 100 === 0 ? 0 : 2,
  }).format(minor / 100);
}

export function formatNumber(n: number, digits: DigitStyle = "latn"): string {
  return new Intl.NumberFormat(`ar-u-nu-${digits}`).format(n);
}

export function formatGregorian(date: Date, digits: DigitStyle = "latn"): string {
  return new Intl.DateTimeFormat(`ar-u-ca-gregory-nu-${digits}`, { dateStyle: "long" }).format(
    date,
  );
}

export function formatHijri(date: Date, digits: DigitStyle = "latn"): string {
  return new Intl.DateTimeFormat(`ar-u-ca-islamic-umalqura-nu-${digits}`, {
    dateStyle: "long",
  }).format(date);
}

/**
 * Formats a calendar day (a UTC-midnight Date, e.g. an event date) without
 * any time-zone shift, in the Gregorian or Umm al-Qura Hijri calendar.
 */
export function formatDay(
  date: Date,
  options: Intl.DateTimeFormatOptions,
  digits: DigitStyle = "latn",
  calendar: "gregory" | "islamic-umalqura" = "gregory",
): string {
  return new Intl.DateTimeFormat(`ar-u-ca-${calendar}-nu-${digits}`, {
    ...options,
    timeZone: "UTC",
  }).format(date);
}
