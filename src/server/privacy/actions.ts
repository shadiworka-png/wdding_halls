"use server";

import { t } from "@/lib/i18n";
import type { Messages } from "@/messages/ar";
import { requireUser } from "@/server/auth/session";
import { signOut } from "@/server/auth/index";
import { deleteMyAccount, PrivacyError } from "./service";

type ErrorKey = keyof Messages["errors"];
export type PrivacyActionResult = { ok: true } | { ok: false; error: ErrorKey };

/** Closes the signed-in customer's account, then signs them out to the home page. */
export async function deleteMyAccountAction(confirmPhrase: unknown): Promise<PrivacyActionResult> {
  const user = await requireUser();
  try {
    await deleteMyAccount(user, confirmPhrase);
  } catch (e) {
    if (e instanceof PrivacyError)
      return { ok: false, error: (e.code in t.errors ? e.code : "generic") as ErrorKey };
    throw e;
  }
  await signOut({ redirectTo: "/?accountDeleted=1" });
  return { ok: true };
}
