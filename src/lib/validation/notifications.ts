import { z } from "zod";
import { parseThresholdList } from "@/lib/notifications/reminders";

/**
 * Zod schemas for Phase 7 (notifications). Messages are keys of `errors` in
 * messages/ar.ts.
 */
const bool = z.preprocess((v) => v === true || v === "true" || v === "on", z.boolean());

/** C-16: the channels a user wants besides in-app (always on). */
export const notificationPrefsSchema = z.object({ email: bool, sms: bool });

export const ANNOUNCEMENT_AUDIENCES = ["ALL", "CUSTOMERS", "HALLS"] as const;
export type AnnouncementAudience = (typeof ANNOUNCEMENT_AUDIENCES)[number];

/** A-11: an announcement to every user or one group. */
export const announcementSchema = z.object({
  audience: z.enum(ANNOUNCEMENT_AUDIENCES, { errorMap: () => ({ message: "required" }) }),
  title: z
    .string({ required_error: "required" })
    .trim()
    .min(3, "titleTooShort")
    .max(120, "tooLong"),
  body: z
    .string({ required_error: "required" })
    .trim()
    .min(10, "bodyTooShort")
    .max(1000, "tooLong"),
  email: bool,
  sms: bool,
});

/** "7, 1" (or an array) -> [7, 1], each within [min, max]; at most 4 values. */
const thresholds = (min: number, max: number) =>
  z.preprocess(
    (v) => (Array.isArray(v) ? v : typeof v === "string" ? parseThresholdList(v) : null),
    z
      .array(z.number().int(), { invalid_type_error: "invalidThresholds" })
      .max(4, "invalidThresholds")
      .refine((a) => a.every((n) => n >= min && n <= max), "invalidThresholds"),
  );

/** S-04: reminder thresholds (admin settings, section "notifications"). */
export const reminderSettingsSchema = z.object({
  paymentHoursBefore: thresholds(1, 168),
  confirmHoursBefore: thresholds(1, 168),
  eventDaysBeforeCustomer: thresholds(0, 60),
  eventDaysBeforeHall: thresholds(0, 60),
  balanceDaysBefore: z.preprocess(
    (v) => (typeof v === "string" ? (v.trim() === "" ? Number.NaN : Number(v.trim())) : v),
    z
      .number({ invalid_type_error: "invalidThresholds" })
      .int("invalidThresholds")
      .min(0, "invalidThresholds")
      .max(60, "invalidThresholds"),
  ),
});
