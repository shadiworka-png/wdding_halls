/**
 * Structured log lines (Phase 9, SPEC §8 Observability): one JSON object per
 * line, so any log collector (Docker, journald, a hosting dashboard) can
 * filter by level and field. Pure, so it runs in Node and Edge alike.
 */
export type LogLevel = "debug" | "info" | "warn" | "error";
export type LogFields = Record<string, unknown>;

/** Keys whose values never reach a log line, wherever they appear. */
const SECRET_KEY = /pass(word)?|secret|token|authorization|cookie|^otp|otpcode|codehash|iban/i;

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>))
    out[k] = SECRET_KEY.test(k) ? "[redacted]" : redact(v, depth + 1);
  return out;
}

export function serializeError(e: unknown): LogFields {
  if (e instanceof Error)
    return {
      name: e.name,
      message: e.message,
      stack: e.stack?.split("\n").slice(0, 12).join("\n"),
      ...("digest" in e && e.digest ? { digest: String(e.digest) } : {}),
    };
  return { message: String(e) };
}

export function formatLogLine(
  level: LogLevel,
  msg: string,
  fields: LogFields = {},
  now: Date = new Date(),
): string {
  const safe = redact(fields) as LogFields;
  if (safe.error !== undefined) safe.error = serializeError(fields.error);
  return JSON.stringify({ time: now.toISOString(), level, msg, ...safe });
}
