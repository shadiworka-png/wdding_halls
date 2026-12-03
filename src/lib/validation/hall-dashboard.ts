import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { BOOKING_STATUSES } from "@/lib/bookings/state-machine";
import { nameSchema, phoneSchema } from "./auth";
import { PERIODS, idSchema, riyalsToMinor } from "./hall";

/**
 * Zod schemas for the hall manager dashboard (Phase 5). Messages are keys of
 * `errors` in messages/ar.ts. Every server action parses its input with one.
 */
const isoDate = z.string({ required_error: "required" }).refine(isIsoDate, "invalidDate");
const period = z.enum(PERIODS, { errorMap: () => ({ message: "required" }) });

// ─── Calendar (H-06) ─────────────────────────────────────────────────────

export const blockSlotSchema = z.object({
  hallId: idSchema,
  date: isoDate,
  period,
  reason: z.string().trim().max(200, "tooLong").default(""),
});

export const unblockSlotSchema = z.object({ hallId: idSchema, date: isoDate, period });

// ─── Packages and services (H-05) ─────────────────────────────────────────

const requiredPrice = riyalsToMinor.refine((v) => v !== null, "invalidPrice");

const optionalGuests = z
  .union([z.string(), z.number(), z.null(), z.undefined()])
  .transform((v, ctx) => {
    if (v === null || v === undefined || String(v).trim() === "") return null;
    const n = Number(String(v).trim());
    if (!Number.isInteger(n) || n < 1 || n > 20000) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "invalidNumber" });
      return z.NEVER;
    }
    return n;
  });

/** One item per line (or an array); blank lines dropped. */
const itemList = z
  .union([z.string(), z.array(z.string())])
  .default([])
  .transform((v) =>
    (Array.isArray(v) ? v : v.split(/\r?\n/)).map((s) => s.trim()).filter((s) => s.length > 0),
  )
  .refine((items) => items.length <= 30 && items.every((s) => s.length <= 100), "tooLong");

export const packageSchema = z.object({
  hallId: idSchema,
  packageId: z
    .union([idSchema, z.literal(""), z.null(), z.undefined()])
    .transform((v) => (v ? v : null)),
  name: z.string({ required_error: "required" }).trim().min(2, "nameTooShort").max(80, "tooLong"),
  description: z.string().trim().max(500, "tooLong").default(""),
  price: requiredPrice,
  maxGuests: optionalGuests,
  includedItems: itemList,
});
export type PackageInput = z.input<typeof packageSchema>;

export const serviceSchema = z.object({
  hallId: idSchema,
  serviceId: z
    .union([idSchema, z.literal(""), z.null(), z.undefined()])
    .transform((v) => (v ? v : null)),
  name: z.string({ required_error: "required" }).trim().min(2, "nameTooShort").max(80, "tooLong"),
  priceType: z.enum(["FLAT", "PER_GUEST"], { errorMap: () => ({ message: "required" }) }),
  price: requiredPrice,
});
export type ServiceInput = z.input<typeof serviceSchema>;

export const setActiveSchema = z.object({
  hallId: idSchema,
  id: idSchema,
  kind: z.enum(["package", "service"]),
  active: z.boolean(),
});

// ─── Staff (H-14) ─────────────────────────────────────────────────────────

export const staffInviteSchema = z.object({
  name: nameSchema,
  phone: phoneSchema,
  hallIds: z
    .array(idSchema, { required_error: "hallRequired" })
    .min(1, "hallRequired")
    .max(50)
    .transform((ids) => [...new Set(ids)]),
  canBlockDates: z.boolean().default(false),
});
export type StaffInviteInput = z.input<typeof staffInviteSchema>;

export const staffLinkSchema = z.object({ staffId: idSchema, canBlockDates: z.boolean() });
export const staffRemoveSchema = z.object({ staffId: idSchema });

// ─── Finances (H-10) ─────────────────────────────────────────────────────

export const recordBalanceSchema = z.object({ bookingId: idSchema });

// ─── List filters (H-08), from the URL ───────────────────────────────────

export const BOOKING_FILTER_KEYS = ["action", "upcoming", "all", ...BOOKING_STATUSES] as const;
export type BookingFilterKey = (typeof BOOKING_FILTER_KEYS)[number];

const optionalDate = z
  .string()
  .optional()
  .transform((v) => (v && isIsoDate(v) ? v : undefined));

export const bookingFilterSchema = z.object({
  filter: z.enum(BOOKING_FILTER_KEYS).catch("upcoming").default("upcoming"),
  hall: z
    .string()
    .max(64)
    .optional()
    .catch(undefined)
    .transform((v) => v || undefined),
  from: optionalDate.catch(undefined),
  to: optionalDate.catch(undefined),
});
export type BookingFilter = z.output<typeof bookingFilterSchema>;
