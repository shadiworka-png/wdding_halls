/**
 * IBAN checks for the platform's bank account and halls' payout accounts.
 * Format: 2 letters, 2 check digits, up to 30 letters/digits; valid when the
 * ISO 13616 mod-97 check gives 1. Spaces are ignored.
 */
export function normalizeIban(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[\s-]/g, "")
    .toUpperCase();
}

export function isValidIban(value: string): boolean {
  const iban = normalizeIban(value);
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(iban)) return false;
  const rearranged = iban.slice(4) + iban.slice(0, 4);
  let remainder = 0;
  for (const ch of rearranged) {
    const digits = /\d/.test(ch) ? ch : String(ch.charCodeAt(0) - 55);
    for (const d of digits) remainder = (remainder * 10 + Number(d)) % 97;
  }
  return remainder === 1;
}

/** "SA03 8000 0000 6080 1016 7519" for display. */
export function formatIban(value: string): string {
  return normalizeIban(value)
    .replace(/(.{4})/g, "$1 ")
    .trim();
}

/** Only the last 4 characters, for lists and notifications. */
export function maskIban(value: string): string {
  const iban = normalizeIban(value);
  return iban.length <= 4 ? iban : `•••• ${iban.slice(-4)}`;
}
