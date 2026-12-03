import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/session";
import { openNotification } from "@/server/notifications/inbox";

/**
 * Opens one of the signed-in user's notifications: marks it read and goes to
 * the page it is about (a local path only), or back to the list.
 */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.redirect(new URL("/sign-in", request.url));
  const { id } = await params;
  const href = await openNotification(user.id, id);
  return NextResponse.redirect(new URL(href ?? "/notifications", request.url));
}
