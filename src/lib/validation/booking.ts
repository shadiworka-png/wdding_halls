import { z } from "zod";
import { isIsoDate } from "@/lib/dates";
import { PERIODS, idSchema } from "./hall";

/** Zod schemas for booking actions. Messages are keys of `errors` in messages/ar.ts. */
export const bookingRequestSchema = z.object({
  hallId: idSchema,
  date: z.string({ required_error: "required" }).refine(isIsoDate, "invalidDate"),
  period: z.enum(PERIODS, { errorMap: () => ({ message: "required" }) }),
  guests: z.coerce
    .number({ invalid_type_error: "invalidNumber" })
    .int("invalidNumber")
    .min(1, "invalidNumber")
    .max(20000, "invalidNumber"),
  packageId: z
    .union([idSchema, z.literal(""), z.null(), z.undefined()])
    .transform((v) => (v ? v : null)),
  serviceIds: z
    .array(idSchema)
    .max(50)
    .default([])
    .transform((ids) => [...new Set(ids)]),
});
export type BookingRequestInput = z.input<typeof bookingRequestSchema>;

export const bookingIdSchema = z.object({ bookingId: idSchema });

export const rejectBookingSchema = z.object({
  bookingId: idSchema,
  reason: z
    .string({ required_error: "noteRequired" })
    .trim()
    .min(5, "noteRequired")
    .max(1000, "tooLong"),
});

export const paymentResultSchema = z.object({
  paymentId: idSchema,
  outcome: z.enum(["SUCCEEDED", "FAILED"]),
});
