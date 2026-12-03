"use server";

import { revalidatePath } from "next/cache";
import { t } from "@/lib/i18n";
import type { Messages } from "@/messages/ar";
import { requireUser } from "@/server/auth/session";
import { markAllRead, updatePreferences } from "./inbox";

/**
 * Server actions of the bell and the notification preferences (C-16). Each
 * one acts only on the signed-in user's own data (id from the session).
 */
type ErrorKey = keyof Messages["errors"];
export type NotificationActionResult =
  { ok: true } | { ok: false; error: ErrorKey; fieldErrors?: Record<string, ErrorKey> };

export async function markAllReadAction(): Promise<NotificationActionResult> {
  const user = await requireUser();
  await markAllRead(user.id);
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function updateNotificationPrefsAction(
  input: unknown,
): Promise<NotificationActionResult> {
  const user = await requireUser();
  const error = await updatePreferences(user.id, input);
  if (error) {
    const fieldErrors: Record<string, ErrorKey> = {};
    for (const issue of error.issues) {
      const key = String(issue.path[0] ?? "form");
      fieldErrors[key] ??= (issue.message in t.errors ? issue.message : "generic") as ErrorKey;
    }
    return { ok: false, error: "validation", fieldErrors };
  }
  revalidatePath("/profile");
  return { ok: true };
}
