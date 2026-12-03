import "server-only";
import { headers } from "next/headers";
import { prisma } from "@/lib/prisma";
import {
  RATE_LIMITS,
  clientIpFrom,
  type RateLimitName,
  type RateLimitRule,
} from "@/lib/security/rate-limits";

export type RateLimitResult = { ok: boolean; count: number; retryAfterSeconds: number };

/**
 * Counts one hit for `key` in a fixed window and says whether it is within
 * `rule.limit`. One atomic statement, so concurrent requests on several app
 * instances count correctly.
 */
export async function hitRateLimit(key: string, rule: RateLimitRule): Promise<RateLimitResult> {
  const rows = await prisma.$queryRaw<{ count: number; windowStart: Date }[]>`
    INSERT INTO "RateLimit" ("key", "count", "windowStart")
    VALUES (${key}, 1, now())
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "RateLimit"."windowStart" <= now() - make_interval(secs => ${rule.windowSeconds})
                     THEN 1 ELSE "RateLimit"."count" + 1 END,
      "windowStart" = CASE WHEN "RateLimit"."windowStart" <= now() - make_interval(secs => ${rule.windowSeconds})
                     THEN now() ELSE "RateLimit"."windowStart" END
    RETURNING "count", "windowStart"`;
  const { count, windowStart } = rows[0]!;
  const ends = windowStart.getTime() + rule.windowSeconds * 1000;
  return {
    ok: count <= rule.limit,
    count,
    retryAfterSeconds: Math.max(1, Math.ceil((ends - Date.now()) / 1000)),
  };
}

const PASS: RateLimitResult = { ok: true, count: 0, retryAfterSeconds: 0 };

/**
 * Hits a named limit from RATE_LIMITS for one subject (an IP, a user id, an
 * email…). An unknown IP is not limited by IP: without a trusted proxy header
 * every visitor would share one bucket, and one abuser could lock everyone
 * out. RATE_LIMITS_DISABLED=true turns limits off for automated E2E runs; it
 * must never be set on a public deployment.
 */
export function hitNamedLimit(name: RateLimitName, subject: string): Promise<RateLimitResult> {
  if (process.env.RATE_LIMITS_DISABLED === "true") return Promise.resolve(PASS);
  if (subject === "unknown") return Promise.resolve(PASS);
  return hitRateLimit(`${name}:${subject}`, RATE_LIMITS[name]);
}

/** The caller's IP inside a server action or route (from proxy headers); "unknown" elsewhere. */
export async function currentClientIp(): Promise<string> {
  try {
    const h = await headers();
    return clientIpFrom((n) => h.get(n));
  } catch {
    return "unknown";
  }
}

/** Removes counters whose window ended more than a day ago (called by the cron job). */
export async function pruneRateLimits(): Promise<number> {
  return prisma.$executeRaw`DELETE FROM "RateLimit" WHERE "windowStart" < now() - interval '1 day'`;
}
