import { describe, expect, it } from "vitest";
import { hallManagerSignUpSchema, otpSignInSchema, passwordSchema } from "./auth";

describe("auth validation", () => {
  it("requires a letter and a digit in passwords", () => {
    expect(passwordSchema.safeParse("Munasaba@123").success).toBe(true);
    expect(passwordSchema.safeParse("كلمةسر123").success).toBe(true);
    expect(passwordSchema.safeParse("12345678").success).toBe(false);
    expect(passwordSchema.safeParse("abcdefgh").success).toBe(false);
    expect(passwordSchema.safeParse("a1").success).toBe(false);
  });

  it("does not accept a role from input on manager sign-up", () => {
    const r = hallManagerSignUpSchema.safeParse({
      name: "مدير",
      email: "M@Example.test",
      phone: "0501234567",
      password: "abc12345",
      role: "ADMIN",
    });
    expect(r.success).toBe(true);
    expect(r.success && "role" in r.data).toBe(false);
    expect(r.success && r.data.email).toBe("m@example.test");
  });

  it("accepts only 6-digit OTP codes", () => {
    expect(otpSignInSchema.safeParse({ phone: "0501234567", code: "123456" }).success).toBe(true);
    expect(otpSignInSchema.safeParse({ phone: "0501234567", code: "12345" }).success).toBe(false);
    expect(otpSignInSchema.safeParse({ phone: "0501234567", code: "12345a" }).success).toBe(false);
  });
});
