"use server";

import { revalidatePath } from "next/cache";
import { t } from "@/lib/i18n";
import type { Messages } from "@/messages/ar";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { BookingError } from "@/server/bookings/service";
import { AdminError } from "./errors";
import { reviewBankReceipt } from "./payments";
import { adminCancelBooking, completeBankRefund, issueExtraRefund, releasePayout } from "./finance";
import { setUserStatus } from "./users";
import { resolveDispute } from "./disputes";
import { updateSettingsSection } from "./settings";
import { setHallFeatured } from "./content";
import { reviewPayoutAccount } from "./payout-accounts";
import { sendAnnouncement } from "@/server/notifications/announcements";

/**
 * Server actions of the site admin (Phase 6). Each one checks the ADMIN role
 * on the server (requireRole) and leaves every rule to the service it calls,
 * which checks the role again.
 */
type ErrorKey = keyof Messages["errors"];
export type AdminActionResult =
  | { ok: true; message?: string }
  | { ok: false; error: ErrorKey; fieldErrors?: Record<string, ErrorKey>; detail?: string };

function errorKey(key: string): ErrorKey {
  return (key in t.errors ? key : "generic") as ErrorKey;
}

async function run(fn: () => Promise<unknown>): Promise<AdminActionResult> {
  try {
    await fn();
    revalidatePath("/admin", "layout");
    return { ok: true };
  } catch (e) {
    if (e instanceof AdminError || e instanceof BookingError) {
      const fieldErrors = e.fieldErrors
        ? Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, errorKey(v)]))
        : undefined;
      return {
        ok: false,
        error: errorKey(e.code),
        fieldErrors,
        detail: e instanceof AdminError ? e.detail : undefined,
      };
    }
    throw e;
  }
}

const admin = () => requireRole(["ADMIN"]);

function refreshPublic() {
  revalidatePath("/", "layout");
}

export async function reviewReceiptAction(input: unknown) {
  const user = await admin();
  const settings = await getSettings();
  return run(() => reviewBankReceipt(user, input, settings));
}

export async function releasePayoutAction(input: unknown) {
  const user = await admin();
  const settings = await getSettings();
  return run(() => releasePayout(user, input, settings));
}

export async function completeRefundAction(input: unknown) {
  const user = await admin();
  const settings = await getSettings();
  return run(() => completeBankRefund(user, input, settings));
}

export async function issueRefundAction(input: unknown) {
  const user = await admin();
  const settings = await getSettings();
  return run(() => issueExtraRefund(user, input, settings));
}

export async function adminCancelBookingAction(input: unknown) {
  const user = await admin();
  const settings = await getSettings();
  const result = await run(() => adminCancelBooking(user, input, settings));
  if (result.ok) refreshPublic();
  return result;
}

export async function setUserStatusAction(input: unknown) {
  const user = await admin();
  return run(() => setUserStatus(user, input));
}

export async function resolveDisputeAction(input: unknown) {
  const user = await admin();
  const settings = await getSettings();
  const result = await run(() => resolveDispute(user, input, settings));
  if (result.ok) refreshPublic();
  return result;
}

export async function updateSettingsAction(section: unknown, input: unknown) {
  const user = await admin();
  const result = await run(() => updateSettingsSection(user, section, input));
  if (result.ok) refreshPublic();
  return result;
}

export async function setHallFeaturedAction(input: unknown) {
  const user = await admin();
  const result = await run(() => setHallFeatured(user, input));
  if (result.ok) refreshPublic();
  return result;
}

export async function reviewPayoutAccountAction(input: unknown) {
  const user = await admin();
  return run(() => reviewPayoutAccount(user, input));
}

/** A-11: returns how many users the announcement reached (shown in the form). */
export async function sendAnnouncementAction(input: unknown): Promise<AdminActionResult> {
  const user = await admin();
  let recipients = 0;
  const result = await run(async () => {
    recipients = (await sendAnnouncement(user, input)).recipients;
  });
  return result.ok ? { ok: true, message: String(recipients) } : result;
}
