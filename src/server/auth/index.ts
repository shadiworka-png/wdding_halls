import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import { normalizePhone } from "@/lib/phone";
import { authConfig } from "./auth.config";
import { verifyPassword } from "./password";
import { getOtpService } from "./otp-service";
import { otpSignInSchema, passwordSignInSchema } from "@/lib/validation/auth";

/** Sign-in failure with a message key from messages/ar.ts `errors`. */
export class SignInError extends CredentialsSignin {
  constructor(code: string) {
    super();
    this.code = code;
  }
}

// Used to keep the timing of "unknown user" close to "wrong password".
const DUMMY_HASH = "$2b$12$bC04WpLho5pP0ji0BDTkd.5kxzssUdkuqjfX2dCryqwm7I9gVJL5.";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      id: "password",
      credentials: { identifier: {}, password: {} },
      async authorize(raw) {
        const parsed = passwordSignInSchema.safeParse(raw);
        if (!parsed.success) throw new SignInError("invalidCredentials");
        const { identifier, password } = parsed.data;
        const phone = normalizePhone(identifier);
        const user = await prisma.user.findFirst({
          where: identifier.includes("@")
            ? { email: identifier.toLowerCase() }
            : { phone: phone ?? "\u0000" },
        });
        const ok = await verifyPassword(password, user?.passwordHash ?? DUMMY_HASH);
        if (!user || !user.passwordHash || !ok) throw new SignInError("invalidCredentials");
        if (user.status === "SUSPENDED") throw new SignInError("accountSuspended");
        return { id: user.id, name: user.name, email: user.email, role: user.role };
      },
    }),
    Credentials({
      id: "otp",
      credentials: { phone: {}, code: {}, name: {} },
      async authorize(raw) {
        const input = raw as Record<string, unknown>;
        const parsed = otpSignInSchema.safeParse({
          phone: input.phone,
          code: input.code,
          name: typeof input.name === "string" && input.name.trim() !== "" ? input.name : undefined,
        });
        if (!parsed.success) throw new SignInError("otpInvalid");
        const { phone, code, name } = parsed.data;

        const existing = await prisma.user.findUnique({ where: { phone } });
        if (!existing && !name) throw new SignInError("otpNoAccount");
        if (existing?.status === "SUSPENDED") throw new SignInError("accountSuspended");

        const otp = await getOtpService();
        const result = await otp.verify(phone, code);
        if (!result.ok) throw new SignInError(result.error);

        // A verified phone with no account signs up as a CUSTOMER (the only role open to OTP sign-up).
        const user = existing
          ? await prisma.user.update({
              where: { id: existing.id },
              data: { phoneVerifiedAt: existing.phoneVerifiedAt ?? new Date() },
            })
          : await prisma.user.create({
              data: { name: name!, phone, role: "CUSTOMER", phoneVerifiedAt: new Date() },
            });
        return { id: user.id, name: user.name, email: user.email, role: user.role };
      },
    }),
  ],
});
