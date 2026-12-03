import { z } from "zod";

/**
 * Zod schemas for the hall application steps and admin decisions.
 * Error messages are keys of `errors` in messages/ar.ts. Lists that come from
 * settings (cities, areas, amenities) are checked again on the server.
 */
export const HALL_TYPES = ["MEN", "WOMEN", "MIXED", "OUTDOOR"] as const;
export const PERIODS = ["MORNING", "EVENING", "FULL_DAY"] as const;
export const DAY_TYPES = ["WEEKDAY", "WEEKEND", "SEASON"] as const;
export const DOCUMENT_KINDS = ["COMMERCIAL_REGISTRATION", "LICENCE", "OTHER"] as const;

const text = (min: number, max: number, tooShort: string) =>
  z
    .string({ required_error: "required" })
    .trim()
    .min(1, "required")
    .min(min, tooShort)
    .max(max, "tooLong");

export const basicsSchema = z.object({
  name: text(3, 80, "hallNameTooShort"),
  type: z.enum(HALL_TYPES, { errorMap: () => ({ message: "required" }) }),
  description: text(30, 3000, "descriptionTooShort"),
  policies: z.string().trim().max(3000, "tooLong").default(""),
});

/** Optional coordinate typed as text in a form. */
const coordinate = (min: number, max: number) =>
  z.union([z.string(), z.number(), z.null(), z.undefined()]).transform((v, ctx) => {
    if (v === null || v === undefined || (typeof v === "string" && v.trim() === "")) return null;
    const n = typeof v === "number" ? v : Number(v.trim());
    if (!Number.isFinite(n) || n < min || n > max) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "invalidCoordinate" });
      return z.NEVER;
    }
    return Math.round(n * 1e6) / 1e6;
  });

export const locationSchema = z
  .object({
    city: z.string({ required_error: "required" }).trim().min(1, "required"),
    area: z.string({ required_error: "required" }).trim().min(1, "required"),
    lat: coordinate(-90, 90),
    lng: coordinate(-180, 180),
  })
  .superRefine((v, ctx) => {
    if (v.lat === null)
      ctx.addIssue({ code: "custom", path: ["lat"], message: "locationRequired" });
    if (v.lng === null)
      ctx.addIssue({ code: "custom", path: ["lng"], message: "locationRequired" });
  });

const guests = z.coerce
  .number({ invalid_type_error: "invalidNumber" })
  .int("invalidNumber")
  .min(1, "invalidNumber")
  .max(20000, "invalidNumber");

export const capacitySchema = z
  .object({ capacityMin: guests, capacityMax: guests })
  .refine((v) => v.capacityMax >= v.capacityMin, {
    path: ["capacityMax"],
    message: "capacityRange",
  });

export function priceKey(period: (typeof PERIODS)[number], dayType: (typeof DAY_TYPES)[number]) {
  return `${period}_${dayType}` as const;
}
export const PRICE_KEYS = PERIODS.flatMap((p) => DAY_TYPES.map((d) => priceKey(p, d)));

/** Price typed in whole currency units (up to 2 decimals) -> integer minor units, or null when empty. */
export const riyalsToMinor = z
  .union([z.string(), z.number(), z.null(), z.undefined()])
  .transform((v, ctx) => {
    if (v === null || v === undefined) return null;
    const s = String(v)
      .trim()
      .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
    if (s === "") return null;
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(s) || Number(s) <= 0) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "invalidPrice" });
      return z.NEVER;
    }
    const [whole, frac = ""] = s.split(".");
    return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  });

export const pricesSchema = z
  .object(
    Object.fromEntries(PRICE_KEYS.map((k) => [k, riyalsToMinor])) as Record<
      (typeof PRICE_KEYS)[number],
      typeof riyalsToMinor
    >,
  )
  .transform((v) =>
    PERIODS.flatMap((period) =>
      DAY_TYPES.flatMap((dayType) => {
        const price = v[priceKey(period, dayType)];
        return price === null ? [] : [{ period, dayType, price }];
      }),
    ),
  )
  .refine((rows) => rows.length > 0, { path: ["form"], message: "pricesRequired" });

export const facilitiesSchema = z.object({
  amenities: z.array(z.string().trim().min(1).max(60)).max(50).default([]),
});

export const documentKindSchema = z.enum(DOCUMENT_KINDS);

export const idSchema = z.string().min(1).max(64);

export const adminDecisionSchema = z
  .object({
    hallId: idSchema,
    action: z.enum(["APPROVE", "REJECT", "REQUEST_CHANGES", "SUSPEND", "HIDE", "REACTIVATE"]),
    note: z.string().trim().max(2000, "tooLong").default(""),
  })
  .superRefine((v, ctx) => {
    if (["REJECT", "REQUEST_CHANGES", "SUSPEND"].includes(v.action) && v.note.length < 5)
      ctx.addIssue({ code: "custom", path: ["note"], message: "noteRequired" });
  });

export const pendingDecisionSchema = z
  .object({
    hallId: idSchema,
    approve: z.boolean(),
    note: z.string().trim().max(2000, "tooLong").default(""),
  })
  .superRefine((v, ctx) => {
    if (!v.approve && v.note.length < 5)
      ctx.addIssue({ code: "custom", path: ["note"], message: "noteRequired" });
  });

export const photoMoveSchema = z.object({
  hallId: idSchema,
  photoId: idSchema,
  direction: z.enum(["up", "down"]),
});
