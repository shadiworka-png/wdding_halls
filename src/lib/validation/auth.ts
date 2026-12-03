import { z } from "zod";
import { normalizePhone } from "@/lib/phone";

/** Zod schemas for every auth input. Error messages are keys of `errors` in messages/ar.ts. */
export const phoneSchema = z
  .string({ required_error: "required" })
  .trim()
  .min(1, "required")
  .transform((v, ctx) => {
    const n = normalizePhone(v);
    if (!n) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "invalidPhone" });
      return z.NEVER;
    }
    return n;
  });

export const emailSchema = z
  .string({ required_error: "required" })
  .trim()
  .toLowerCase()
  .min(1, "required")
  .email("invalidEmail")
  .max(254, "invalidEmail");

export const passwordSchema = z
  .string({ required_error: "required" })
  .min(8, "weakPassword")
  .max(128, "weakPassword")
  .regex(/[A-Za-z؀-ۿ]/, "weakPassword")
  .regex(/\d/, "weakPassword");

export const nameSchema = z
  .string({ required_error: "required" })
  .trim()
  .min(2, "nameTooShort")
  .max(80, "nameTooShort");

export const otpCodeSchema = z
  .string({ required_error: "required" })
  .trim()
  .regex(/^\d{6}$/, "otpInvalid");

export const passwordSignInSchema = z.object({
  identifier: z.string().trim().min(1, "required").max(254),
  password: z.string().min(1, "required").max(128),
});

export const otpRequestSchema = z.object({ phone: phoneSchema });

export const otpSignInSchema = z.object({
  phone: phoneSchema,
  code: otpCodeSchema,
  // Present only when signing up: creates a CUSTOMER account after a verified code.
  name: nameSchema.optional(),
});

export const customerEmailSignUpSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  password: passwordSchema,
});

export const hallManagerSignUpSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  phone: phoneSchema,
  password: passwordSchema,
});

export const profileNameSchema = z.object({ name: nameSchema });
