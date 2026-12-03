import { createHmac, randomInt, timingSafeEqual } from "node:crypto";

/**
 * Phone OTP logic. Pure helpers plus an OtpService that depends on a small
 * store interface, so it is unit-testable without a database.
 */

export type OtpRecord = {
  id: string;
  phone: string;
  codeHash: string;
  expiresAt: Date;
  attempts: number;
  consumedAt: Date | null;
  createdAt: Date;
};

export interface OtpStore {
  create(data: { phone: string; codeHash: string; expiresAt: Date }): Promise<OtpRecord>;
  /** Most recent code for the phone, consumed or not. */
  findLatest(phone: string): Promise<OtpRecord | null>;
  countSince(phone: string, since: Date): Promise<number>;
  incrementAttempts(id: string): Promise<void>;
  /** Marks the code used. Must succeed only once (returns false if already consumed). */
  consume(id: string, at: Date): Promise<boolean>;
}

export type OtpConfig = {
  ttlMinutes: number;
  maxAttempts: number;
  resendSeconds: number;
  maxPerHour: number;
  secret: string;
};

export type OtpRequestResult =
  { ok: true; code: string; expiresAt: Date } | { ok: false; error: "otpRateLimited" };

export type OtpVerifyError = "otpNotFound" | "otpExpired" | "otpTooManyAttempts" | "otpInvalid";
export type OtpVerifyResult = { ok: true } | { ok: false; error: OtpVerifyError };

/** A uniformly random 6-digit code (leading zeros allowed). */
export function generateOtpCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/** HMAC of phone + code with the server secret; the plain code is never stored. */
export function hashOtp(phone: string, code: string, secret: string): string {
  return createHmac("sha256", secret).update(`${phone}:${code}`).digest("hex");
}

function safeEqualHex(a: string, b: string): boolean {
  const ba = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/**
 * Checks a code against a stored record without side effects.
 * Order matters: a used, expired or exhausted record never validates.
 */
export function checkOtp(
  record: OtpRecord | null,
  phone: string,
  code: string,
  now: Date,
  cfg: Pick<OtpConfig, "maxAttempts" | "secret">,
): OtpVerifyResult {
  if (!record || record.consumedAt) return { ok: false, error: "otpNotFound" };
  if (record.expiresAt.getTime() <= now.getTime()) return { ok: false, error: "otpExpired" };
  if (record.attempts >= cfg.maxAttempts) return { ok: false, error: "otpTooManyAttempts" };
  if (!safeEqualHex(record.codeHash, hashOtp(phone, code, cfg.secret)))
    return { ok: false, error: "otpInvalid" };
  return { ok: true };
}

export class OtpService {
  constructor(
    private readonly store: OtpStore,
    private readonly cfg: OtpConfig,
    private readonly now: () => Date = () => new Date(),
  ) {}

  /** Creates a new code unless the phone is rate limited. The caller sends it by SMS. */
  async request(phone: string): Promise<OtpRequestResult> {
    const now = this.now();
    const latest = await this.store.findLatest(phone);
    if (latest && now.getTime() - latest.createdAt.getTime() < this.cfg.resendSeconds * 1000) {
      return { ok: false, error: "otpRateLimited" };
    }
    const hourAgo = new Date(now.getTime() - 60 * 60 * 1000);
    if ((await this.store.countSince(phone, hourAgo)) >= this.cfg.maxPerHour) {
      return { ok: false, error: "otpRateLimited" };
    }
    const code = generateOtpCode();
    const expiresAt = new Date(now.getTime() + this.cfg.ttlMinutes * 60 * 1000);
    await this.store.create({ phone, codeHash: hashOtp(phone, code, this.cfg.secret), expiresAt });
    return { ok: true, code, expiresAt };
  }

  /** Verifies and consumes the latest code. Wrong guesses count towards maxAttempts. */
  async verify(phone: string, code: string): Promise<OtpVerifyResult> {
    const record = await this.store.findLatest(phone);
    const result = checkOtp(record, phone, code, this.now(), this.cfg);
    if (!record) return result;
    if (!result.ok) {
      if (result.error === "otpInvalid") await this.store.incrementAttempts(record.id);
      return result;
    }
    // Consume atomically so the same code can never sign in twice.
    if (!(await this.store.consume(record.id, this.now())))
      return { ok: false, error: "otpNotFound" };
    return { ok: true };
  }
}
