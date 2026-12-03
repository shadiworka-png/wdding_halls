import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { isValidIban, normalizeIban } from "@/lib/admin/iban";
import { DISPUTE_ACTIONS } from "@/lib/admin/disputes";
import { idSchema, riyalsToMinor } from "./hall";
import { reminderSettingsSchema } from "./notifications";

/**
 * Zod schemas for the site admin (Phase 6) and the bank-transfer / dispute /
 * payout-account actions of customers and managers. Messages are keys of
 * `errors` in messages/ar.ts.
 */

/** Western or Arabic-Indic digits, trimmed. */
const toAsciiDigits = (v: unknown) =>
  typeof v === "string" ? v.trim().replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)) : v;

const numberIn = (min: number, max: number, message: string, decimals = 0) =>
  z.preprocess(
    (v) => {
      const s = toAsciiDigits(v);
      if (s === "" || s === null || s === undefined) return Number.NaN;
      return Number(s);
    },
    z
      .number({ invalid_type_error: message })
      .refine(
        (n) =>
          Number.isFinite(n) &&
          n >= min &&
          n <= max &&
          Math.round(n * 10 ** decimals) === n * 10 ** decimals,
        message,
      ),
  );

const percent = (min: number) => numberIn(min, 100, "invalidPercent", 2);
const hours = numberIn(1, 720, "invalidHours");

const text = (min: number, max: number) =>
  z
    .string({ required_error: "required" })
    .trim()
    .min(1, "required")
    .min(min, "tooShort")
    .max(max, "tooLong");

const bool = z.preprocess((v) => v === true || v === "true" || v === "on", z.boolean());

// ─── Settings (A-06) ──────────────────────────────────────────────────────

/** 2-decimal currencies only: amounts are stored in hundredths. */
export const CURRENCIES = ["SAR", "AED", "QAR", "EGP", "ILS"] as const;
export const PAYOUT_TIMINGS = ["ON_CONFIRMATION", "AFTER_EVENT"] as const;

export const moneySettingsSchema = z.object({
  depositPercent: percent(1),
  commissionPercent: percent(0),
  payoutTiming: z.enum(PAYOUT_TIMINGS, { errorMap: () => ({ message: "required" }) }),
  currency: z.enum(CURRENCIES, { errorMap: () => ({ message: "required" }) }),
});

export const bookingRulesSchema = z.object({
  paymentTimeoutHours: hours,
  confirmTimeoutHours: hours,
  maxUnpaidHoldsPerCustomer: numberIn(1, 20, "invalidNumber"),
  calendarMonthsAhead: numberIn(1, 36, "invalidNumber"),
});

const tierSchema = z.object({
  minDaysBefore: numberIn(0, 365, "invalidNumber"),
  refundPercent: percent(0),
});

export const cancellationSettingsSchema = z
  .object({
    cancellationTiers: z.array(tierSchema).min(1, "tiersRequired").max(6, "tooMany"),
    hallOrPlatformCancellationRefundPercent: percent(0),
  })
  .superRefine((v, ctx) => {
    const days = v.cancellationTiers.map((x) => x.minDaysBefore);
    if (new Set(days).size !== days.length)
      ctx.addIssue({ code: "custom", path: ["cancellationTiers"], message: "tiersDuplicate" });
    const sorted = [...v.cancellationTiers].sort((a, b) => b.minDaysBefore - a.minDaysBefore);
    // Cancelling earlier never refunds less than cancelling later.
    for (let i = 1; i < sorted.length; i++)
      if (sorted[i]!.refundPercent > sorted[i - 1]!.refundPercent)
        ctx.addIssue({ code: "custom", path: ["cancellationTiers"], message: "tiersOrder" });
  })
  .transform((v) => ({
    ...v,
    cancellationTiers: [...v.cancellationTiers].sort((a, b) => b.minDaysBefore - a.minDaysBefore),
  }));

const isoDate = z.string({ required_error: "required" }).refine(isIsoDate, "invalidDate");

export const calendarSettingsSchema = z.object({
  weekendDays: z
    .array(numberIn(0, 6, "invalidNumber"))
    .max(4, "tooMany")
    .default([])
    .transform((d) => [...new Set(d)].sort()),
  seasons: z
    .array(
      z
        .object({ name: text(2, 60), from: isoDate, to: isoDate })
        .refine((s) => s.from <= s.to, { path: ["to"], message: "dateRange" }),
    )
    .max(50, "tooMany")
    .default([])
    .transform((list) => [...list].sort((a, b) => a.from.localeCompare(b.from))),
});

export const ibanSchema = z
  .string({ required_error: "required" })
  .transform(normalizeIban)
  .refine((v) => v.length > 0, "required")
  .refine(isValidIban, "invalidIban");

export const bankSettingsSchema = z.object({
  enabled: bool,
  bankName: text(2, 80),
  accountName: text(2, 120),
  iban: ibanSchema,
});

/** One item per line (or an array); blank lines and duplicates dropped. */
const lines = (maxItems: number, maxLength: number) =>
  z
    .union([z.string(), z.array(z.string())])
    .default([])
    .transform((v) => [
      ...new Set((Array.isArray(v) ? v : v.split(/\r?\n/)).map((s) => s.trim()).filter(Boolean)),
    ])
    .refine(
      (items) => items.length <= maxItems && items.every((s) => s.length <= maxLength),
      "tooLong",
    );

/**
 * Cities and areas, one city per line: "الرياض: الملقا، النرجس، العليا".
 * Areas are separated by the Arabic or Latin comma.
 */
export const placesSettingsSchema = z.object({
  cities: lines(100, 1000).transform((rows, ctx) => {
    const cities = rows.map((row) => {
      const [name = "", areas = ""] = row.split(/[:：]/, 2);
      return {
        name: name.trim(),
        areas: [
          ...new Set(
            areas
              .split(/[،,]/)
              .map((a) => a.trim())
              .filter(Boolean),
          ),
        ],
      };
    });
    if (
      cities.length === 0 ||
      cities.some((c) => c.name.length < 2 || c.name.length > 60 || c.areas.length === 0) ||
      cities.some((c) => c.areas.some((a) => a.length > 60))
    ) {
      ctx.addIssue({ code: "custom", message: "invalidCities" });
      return z.NEVER;
    }
    if (new Set(cities.map((c) => c.name)).size !== cities.length) {
      ctx.addIssue({ code: "custom", message: "invalidCities" });
      return z.NEVER;
    }
    return cities;
  }),
  amenities: lines(60, 60).refine((a) => a.length > 0, "required"),
});

export const contentSettingsSchema = z.object({
  bannerTitle: z.string().trim().max(120, "tooLong").default(""),
  bannerSubtitle: z.string().trim().max(240, "tooLong").default(""),
  faq: z
    .array(z.object({ question: text(5, 200), answer: text(5, 2000) }))
    .max(30, "tooMany")
    .default([]),
  terms: z.string().trim().max(20000, "tooLong").default(""),
  privacy: z.string().trim().max(20000, "tooLong").default(""),
});

export const engagementSettingsSchema = z.object({
  reviewWindowDays: numberIn(1, 365, "invalidNumber"),
  reviewMaxPhotos: numberIn(0, 10, "invalidNumber"),
  rescheduleMinDaysBefore: numberIn(1, 365, "invalidNumber"),
  rescheduleMaxPerBooking: numberIn(0, 5, "invalidNumber"),
  rescheduleResponseHours: hours,
  chatDaysAfterEvent: numberIn(0, 365, "invalidNumber"),
  chatMaxMessagesPerHour: numberIn(1, 500, "invalidNumber"),
});

export const SETTINGS_SECTIONS = {
  money: moneySettingsSchema,
  bookingRules: bookingRulesSchema,
  cancellation: cancellationSettingsSchema,
  calendar: calendarSettingsSchema,
  bank: bankSettingsSchema,
  places: placesSettingsSchema,
  content: contentSettingsSchema,
  notifications: reminderSettingsSchema,
  engagement: engagementSettingsSchema,
} as const;
export type SettingsSection = keyof typeof SETTINGS_SECTIONS;

// ─── Money actions ────────────────────────────────────────────────────────

const note = z
  .string({ required_error: "required" })
  .trim()
  .min(5, "noteRequired")
  .max(500, "tooLong");
const optionalNote = z.string().trim().max(500, "tooLong").default("");
const reference = z.string().trim().max(100, "tooLong").default("");

export const reviewReceiptSchema = z
  .object({
    transactionId: idSchema,
    approve: bool,
    note: optionalNote,
  })
  .refine((v) => v.approve || v.note.length >= 5, { path: ["note"], message: "noteRequired" });

export const releasePayoutSchema = z.object({ bookingId: idSchema, reference });

export const completeRefundSchema = z.object({ transactionId: idSchema, reference });

const requiredAmount = riyalsToMinor.refine((v) => v !== null, "invalidAmount");

export const issueRefundSchema = z.object({
  bookingId: idSchema,
  amount: requiredAmount,
  reason: note,
});

export const adminCancelSchema = z.object({ bookingId: idSchema, reason: note });

// ─── Users (A-02) ────────────────────────────────────────────────────────

export const userStatusSchema = z.object({
  userId: idSchema,
  status: z.enum(["ACTIVE", "SUSPENDED"]),
  note: optionalNote,
});

// ─── Disputes (A-07) ─────────────────────────────────────────────────────

export const openDisputeSchema = z.object({
  bookingId: idSchema,
  reason: z
    .string({ required_error: "required" })
    .trim()
    .min(10, "reasonTooShort")
    .max(2000, "tooLong"),
});

export const resolveDisputeSchema = z
  .object({
    disputeId: idSchema,
    action: z.enum(DISPUTE_ACTIONS, { errorMap: () => ({ message: "required" }) }),
    resolution: note,
    amount: riyalsToMinor.optional(),
  })
  .superRefine((v, ctx) => {
    if (v.action === "REFUND" && !v.amount)
      ctx.addIssue({ code: "custom", path: ["amount"], message: "invalidAmount" });
  });

// ─── Content (A-09) ──────────────────────────────────────────────────────

export const featuredSchema = z.object({ hallId: idSchema, featured: bool });

// ─── Hall payout account (manager) ───────────────────────────────────────

export const payoutAccountSchema = z.object({
  hallId: idSchema,
  accountName: text(2, 120),
  iban: ibanSchema,
});

/** Admin decision on a hall's requested payout account (X-25). */
export const reviewPayoutAccountSchema = z
  .object({
    hallId: idSchema,
    approve: bool,
    note: optionalNote,
  })
  .refine((v) => v.approve || v.note.length >= 5, { path: ["note"], message: "noteRequired" });
