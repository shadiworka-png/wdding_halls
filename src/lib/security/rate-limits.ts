/**
 * Rate limits (Phase 9, SPEC §8 Security). Fixed windows, counted in the
 * database so every app instance shares them. These are abuse controls, not
 * business rules, so they live here rather than in the Setting table.
 */
export type RateLimitRule = { limit: number; windowSeconds: number };

export const RATE_LIMITS = {
  /** Password sign-in attempts for one email / phone. */
  signInPerIdentifier: { limit: 10, windowSeconds: 15 * 60 },
  /** Sign-in attempts (password or OTP) from one IP address. */
  signInPerIp: { limit: 50, windowSeconds: 15 * 60 },
  /** OTP codes requested from one IP (each phone has its own limits in Setting). */
  otpRequestPerIp: { limit: 20, windowSeconds: 60 * 60 },
  /** New accounts from one IP. */
  signUpPerIp: { limit: 10, windowSeconds: 60 * 60 },
  /** Personal data exports by one user. */
  dataExportPerUser: { limit: 5, windowSeconds: 60 * 60 },
} as const satisfies Record<string, RateLimitRule>;

export type RateLimitName = keyof typeof RATE_LIMITS;

/**
 * The client address from proxy headers. The first X-Forwarded-For entry is
 * the client as seen by the first proxy; deployments must put a proxy in
 * front that overwrites this header (docs/DEPLOYMENT.md).
 */
export function clientIpFrom(get: (name: string) => string | null | undefined): string {
  const forwarded = get("x-forwarded-for");
  const first = forwarded?.split(",")[0]?.trim();
  const ip = first || get("x-real-ip")?.trim() || "unknown";
  // Keep keys short and free of odd characters.
  return ip.slice(0, 64).replace(/[^0-9A-Za-z.:_-]/g, "");
}

/** Normalises an identifier (email or phone) so case or spaces do not dodge the limit. */
export function identifierKey(identifier: string): string {
  return identifier.trim().toLowerCase().replace(/\s+/g, "").slice(0, 200);
}
