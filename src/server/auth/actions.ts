"use server";

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { t, fmt } from "@/lib/i18n";
import type { Messages } from "@/messages/ar";
import { getSmsProvider } from "@/server/providers/sms";
import { signIn, signOut } from "./index";
import { getOtpService } from "./otp-service";
import { hashPassword } from "./password";
import { requireUser } from "./session";
import { safeCallbackUrl } from "./roles";
import { currentClientIp, hitNamedLimit } from "@/server/security/rate-limit";
import {
  customerEmailSignUpSchema,
  hallManagerSignUpSchema,
  otpRequestSchema,
  otpSignInSchema,
  passwordSignInSchema,
  profileNameSchema,
} from "@/lib/validation/auth";

export type ErrorKey = keyof Messages["errors"];
export type ActionResult =
  { ok: true } | { ok: false; error: ErrorKey; fieldErrors?: Record<string, ErrorKey> };

function fromZod(error: z.ZodError): ActionResult {
  const fieldErrors: Record<string, ErrorKey> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? "form");
    if (!fieldErrors[field])
      fieldErrors[field] = (issue.message in t.errors ? issue.message : "generic") as ErrorKey;
  }
  const first = Object.values(fieldErrors)[0] ?? "generic";
  return { ok: false, error: first, fieldErrors };
}

function afterSignInUrl(callbackUrl: unknown): string {
  return safeCallbackUrl(typeof callbackUrl === "string" ? callbackUrl : null) ?? "/after-sign-in";
}

async function runSignIn(
  provider: "password" | "otp",
  data: Record<string, string | undefined>,
  callbackUrl: unknown,
): Promise<ActionResult> {
  try {
    await signIn(provider, { ...data, redirect: false });
  } catch (e) {
    if (e instanceof AuthError) {
      const code = (e as AuthError & { code?: string }).code;
      const key = code && code in t.errors ? (code as ErrorKey) : "invalidCredentials";
      return { ok: false, error: key };
    }
    throw e;
  }
  redirect(afterSignInUrl(callbackUrl));
}

export async function signInWithPasswordAction(
  input: unknown,
  callbackUrl?: string,
): Promise<ActionResult> {
  const parsed = passwordSignInSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  return runSignIn("password", parsed.data, callbackUrl);
}

export async function requestOtpAction(input: unknown): Promise<ActionResult> {
  const parsed = otpRequestSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const { phone } = parsed.data;
  if (!(await hitNamedLimit("otpRequestPerIp", await currentClientIp())).ok)
    return { ok: false, error: "tooManyAttempts" };
  const otp = await getOtpService();
  const result = await otp.request(phone);
  if (!result.ok) return { ok: false, error: result.error };
  await getSmsProvider().send(
    phone,
    fmt("رمز التحقق في {app}: {code}", { app: t.app.name, code: result.code }),
  );
  return { ok: true };
}

export async function signInWithOtpAction(
  input: unknown,
  callbackUrl?: string,
): Promise<ActionResult> {
  const parsed = otpSignInSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const { phone, code, name } = parsed.data;
  if (name) {
    const taken = await prisma.user.findUnique({ where: { phone }, select: { id: true } });
    if (taken) return { ok: false, error: "phoneTaken", fieldErrors: { phone: "phoneTaken" } };
  }
  return runSignIn("otp", { phone, code, name }, callbackUrl);
}

function uniqueViolation(e: unknown): ErrorKey | null {
  if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
    const target = String((e.meta?.target as string[] | undefined)?.join(",") ?? "");
    return target.includes("phone") ? "phoneTaken" : "emailTaken";
  }
  return null;
}

async function signUpAllowed(): Promise<boolean> {
  return (await hitNamedLimit("signUpPerIp", await currentClientIp())).ok;
}

export async function registerCustomerWithEmailAction(input: unknown): Promise<ActionResult> {
  const parsed = customerEmailSignUpSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const { name, email, password } = parsed.data;
  if (!(await signUpAllowed())) return { ok: false, error: "tooManyAttempts" };
  try {
    await prisma.user.create({
      data: { name, email, passwordHash: await hashPassword(password), role: "CUSTOMER" },
    });
  } catch (e) {
    const key = uniqueViolation(e);
    if (key) return { ok: false, error: key, fieldErrors: { email: key } };
    throw e;
  }
  return runSignIn("password", { identifier: email, password }, null);
}

export async function registerHallManagerAction(input: unknown): Promise<ActionResult> {
  const parsed = hallManagerSignUpSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  const { name, email, phone, password } = parsed.data;
  if (!(await signUpAllowed())) return { ok: false, error: "tooManyAttempts" };
  try {
    // Role is fixed here, never taken from input. Admins exist only via seed.
    await prisma.user.create({
      data: {
        name,
        email,
        phone,
        passwordHash: await hashPassword(password),
        role: "HALL_MANAGER",
      },
    });
  } catch (e) {
    const key = uniqueViolation(e);
    if (key)
      return {
        ok: false,
        error: key,
        fieldErrors: { [key === "phoneTaken" ? "phone" : "email"]: key },
      };
    throw e;
  }
  return runSignIn("password", { identifier: email, password }, null);
}

export async function signOutAction(): Promise<void> {
  await signOut({ redirectTo: "/" });
}

export async function updateProfileNameAction(input: unknown): Promise<ActionResult> {
  const user = await requireUser();
  const parsed = profileNameSchema.safeParse(input);
  if (!parsed.success) return fromZod(parsed.error);
  await prisma.user.update({ where: { id: user.id }, data: { name: parsed.data.name } });
  revalidatePath("/profile");
  return { ok: true };
}
