import { t } from "@/lib/i18n";

/** Arabic label of an audit action code; the code itself when unknown. */
export function auditActionLabel(code: string): string {
  const own = t.admin.audit.actions as Record<string, string>;
  const halls = t.adminHalls.auditActions as Record<string, string>;
  return own[code] ?? halls[code] ?? code;
}

/** Compact one-line view of an audit before/after JSON value. */
export function auditJson(value: unknown): string {
  if (value === null || value === undefined) return "";
  const s = JSON.stringify(value);
  return s.length > 300 ? `${s.slice(0, 300)}…` : s;
}
