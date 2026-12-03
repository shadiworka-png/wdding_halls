import { serializeError, type LogFields } from "@/lib/observability/log-format";
import { logger } from "./logger";

/**
 * Error tracking hook (SPEC §8: provider decided later). Every unhandled
 * server error is logged; when ERROR_WEBHOOK_URL is set it is also POSTed
 * there as JSON (any collector that accepts a webhook: a Slack / Teams
 * incoming webhook, a log service, a small function that forwards to
 * Sentry…). To use a full SDK such as Sentry instead, call it from here.
 */
export async function reportError(error: unknown, context: LogFields = {}): Promise<void> {
  logger.error("unhandled error", { ...context, error });
  const url = process.env.ERROR_WEBHOOK_URL;
  if (!url) return;
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        app: "munasaba",
        environment: process.env.APP_ENV ?? process.env.NODE_ENV,
        error: serializeError(error),
        context,
        time: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(3000),
    });
  } catch (e) {
    logger.warn("error webhook failed", { error: e });
  }
}
