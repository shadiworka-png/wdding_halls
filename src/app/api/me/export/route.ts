import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/session";
import { exportMyData } from "@/server/privacy/service";
import { hitNamedLimit } from "@/server/security/rate-limit";

/** Personal data export (Phase 9): everything held about the signed-in user, as JSON. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.status !== "ACTIVE") return new NextResponse(null, { status: 401 });
  const limit = await hitNamedLimit("dataExportPerUser", user.id);
  if (!limit.ok)
    return new NextResponse(null, {
      status: 429,
      headers: { "Retry-After": String(limit.retryAfterSeconds) },
    });
  const data = await exportMyData(user);
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="munasaba-my-data-${day}.json"`,
      "Cache-Control": "private, no-store",
    },
  });
}
