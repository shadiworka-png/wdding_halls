/**
 * Notification channels and user preferences (SPEC §5.3, C-16). Pure: no DB.
 *
 *  - In-app (the bell) is always on and cannot be switched off.
 *  - Email and SMS are each a user choice (both on by default).
 *  - SMS costs money per message, so only the events marked `sms` below go by
 *    SMS at all (deadlines, decisions on a booking or a hall, account events).
 *    Everything else is in-app + email.
 */
export type DeliveryChannel = "EMAIL" | "SMS";
export type Channel = "IN_APP" | DeliveryChannel;

export type NotificationPrefs = { email: boolean; sms: boolean };

export const DEFAULT_PREFS: NotificationPrefs = { email: true, sms: true };

/** Reads the `User.notificationPrefs` JSON, falling back to defaults for anything missing or malformed. */
export function parsePrefs(value: unknown): NotificationPrefs {
  const v = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const r = v as Record<string, unknown>;
  return {
    email: typeof r.email === "boolean" ? r.email : DEFAULT_PREFS.email,
    sms: typeof r.sms === "boolean" ? r.sms : DEFAULT_PREFS.sms,
  };
}

/** Event types also sent by SMS (when the user allows SMS and has a phone). */
export const SMS_TYPES: ReadonlySet<string> = new Set([
  // Customer
  "BOOKING_CREATED",
  "PAYMENT_DUE_SOON",
  "BOOKING_EXPIRED",
  "DEPOSIT_PAID",
  "BOOKING_CONFIRMED",
  "BOOKING_REJECTED",
  "BOOKING_CANCELLED",
  "EVENT_REMINDER",
  "BALANCE_DUE",
  "PAYMENT_REFUNDED_LATE",
  "BANK_RECEIPT_REJECTED",
  "REFUND_SENT",
  "RESCHEDULE_APPROVED",
  "RESCHEDULE_DECLINED",
  // Hall manager / staff
  "RESCHEDULE_REQUESTED",
  "BOOKING_REQUESTED",
  "CONFIRM_REQUEST",
  "CONFIRM_DUE_SOON",
  "PAYOUT_RELEASED",
  "STAFF_INVITED",
  "HALL_APPROVE",
  "HALL_REJECT",
  "HALL_REQUEST_CHANGES",
  "HALL_SUSPEND",
  // Any role
  "ACCOUNT_SUSPENDED",
  "ACCOUNT_REACTIVATED",
]);

export type Recipient = {
  email: string | null;
  phone: string | null;
  notificationPrefs: unknown;
};

/**
 * The outbox channels (besides in-app) one user gets for one event.
 * `allow` lets a caller narrow them further (an announcement the admin sends in-app only).
 */
export function deliveryChannels(
  type: string,
  user: Recipient,
  allow: { email?: boolean; sms?: boolean } = {},
): DeliveryChannel[] {
  const prefs = parsePrefs(user.notificationPrefs);
  const out: DeliveryChannel[] = [];
  if (prefs.email && user.email && allow.email !== false) out.push("EMAIL");
  const smsType = allow.sms === true || (allow.sms !== false && SMS_TYPES.has(type));
  if (prefs.sms && user.phone && smsType) out.push("SMS");
  return out;
}

/** Wait before retry number `attempts` (1 = first retry): 1, 5, 15, 60 minutes, then give up. */
export const RETRY_DELAYS_MINUTES = [1, 5, 15, 60] as const;
export const MAX_DELIVERY_ATTEMPTS = RETRY_DELAYS_MINUTES.length + 1;

export function nextRetryAt(attempts: number, now: Date): Date | null {
  if (attempts >= MAX_DELIVERY_ATTEMPTS) return null;
  const minutes = RETRY_DELAYS_MINUTES[Math.max(0, attempts - 1)] ?? 60;
  return new Date(now.getTime() + minutes * 60_000);
}

/** A notification link must stay on this site: a path, never `//host` or a full URL. */
export function safeHref(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  return value;
}
