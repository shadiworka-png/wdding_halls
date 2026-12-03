import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { logger } from "@/server/observability/logger";

export const dynamic = "force-dynamic";

/**
 * Health check for the load balancer / uptime monitor: 200 when the app can
 * reach the database, 503 otherwise. Reveals nothing else.
 */
export async function GET() {
  const started = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json(
      { status: "ok", db: "ok", ms: Date.now() - started },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    logger.error("health check failed", { error: e });
    return NextResponse.json(
      { status: "error", db: "unreachable" },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
}
