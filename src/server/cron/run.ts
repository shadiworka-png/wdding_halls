import "server-only";
import { NextResponse } from "next/server";
import { checkCronAuth } from "./auth";
import { logger } from "@/server/observability/logger";
import { reportError } from "@/server/observability/errors";

/**
 * Runs one scheduled job behind the CRON_SECRET check, with a log line for
 * every run (duration and counts) and error reporting on failure.
 */
export async function runCronJob(
  request: Request,
  job: string,
  fn: () => Promise<Record<string, unknown>>,
): Promise<NextResponse> {
  const denied = checkCronAuth(request);
  if (denied) {
    logger.warn("cron call refused", { job, status: denied.status });
    return denied;
  }
  const started = Date.now();
  try {
    const result = await fn();
    logger.info("cron job done", { job, ms: Date.now() - started, ...result });
    return NextResponse.json({ ok: true, ...result });
  } catch (e) {
    await reportError(e, { job });
    return NextResponse.json({ ok: false, error: "job failed" }, { status: 500 });
  }
}
