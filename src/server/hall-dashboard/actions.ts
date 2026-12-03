"use server";

import { revalidatePath } from "next/cache";
import { t } from "@/lib/i18n";
import type { Messages } from "@/messages/ar";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { DashboardError } from "./access";
import { blockSlot, unblockSlot } from "./calendar";
import { savePackage, saveService, setCatalogItemActive } from "./catalog";
import { recordBalancePaid, setPayoutAccount } from "./finance";
import { inviteStaff, removeStaffLink, updateStaffLink } from "./staff";

/**
 * Server actions for the hall dashboard (Phase 5). Each one checks the role
 * on the server, then leaves every rule (which hall, which capability) to
 * the service it calls.
 */
type ErrorKey = keyof Messages["errors"];
export type DashboardActionResult =
  { ok: true } | { ok: false; error: ErrorKey; fieldErrors?: Record<string, ErrorKey> };

function errorKey(key: string): ErrorKey {
  return (key in t.errors ? key : "generic") as ErrorKey;
}

async function run(fn: () => Promise<unknown>): Promise<DashboardActionResult> {
  try {
    await fn();
    revalidatePath("/hall-dashboard", "layout");
    return { ok: true };
  } catch (e) {
    if (e instanceof DashboardError) {
      const fieldErrors = e.fieldErrors
        ? Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, errorKey(v)]))
        : undefined;
      return { ok: false, error: errorKey(e.code), fieldErrors };
    }
    throw e;
  }
}

// ─── Calendar (manager, or staff granted blocking) ───────────────────────

export async function blockSlotAction(input: unknown) {
  const user = await requireRole(["HALL_MANAGER", "HALL_STAFF"]);
  const settings = await getSettings();
  const result = await run(() => blockSlot(user, input, settings));
  if (result.ok) revalidatePath("/halls/[slug]", "page");
  return result;
}

export async function unblockSlotAction(input: unknown) {
  const user = await requireRole(["HALL_MANAGER", "HALL_STAFF"]);
  const settings = await getSettings();
  const result = await run(() => unblockSlot(user, input, settings));
  if (result.ok) revalidatePath("/halls/[slug]", "page");
  return result;
}

// ─── Packages and services (manager) ─────────────────────────────────────

export async function savePackageAction(input: unknown) {
  const user = await requireRole(["HALL_MANAGER"]);
  const result = await run(() => savePackage(user, input));
  if (result.ok) revalidatePath("/halls/[slug]", "page");
  return result;
}

export async function saveServiceAction(input: unknown) {
  const user = await requireRole(["HALL_MANAGER"]);
  const result = await run(() => saveService(user, input));
  if (result.ok) revalidatePath("/halls/[slug]", "page");
  return result;
}

export async function setCatalogItemActiveAction(input: unknown) {
  const user = await requireRole(["HALL_MANAGER"]);
  const result = await run(() => setCatalogItemActive(user, input));
  if (result.ok) revalidatePath("/halls/[slug]", "page");
  return result;
}

// ─── Staff (manager) ─────────────────────────────────────────────────────

export async function inviteStaffAction(input: unknown) {
  const user = await requireRole(["HALL_MANAGER"]);
  return run(() => inviteStaff(user, input));
}

export async function updateStaffLinkAction(input: unknown) {
  const user = await requireRole(["HALL_MANAGER"]);
  return run(() => updateStaffLink(user, input));
}

export async function removeStaffLinkAction(input: unknown) {
  const user = await requireRole(["HALL_MANAGER"]);
  return run(() => removeStaffLink(user, input));
}

// ─── Finances (manager) ──────────────────────────────────────────────────

export async function recordBalanceAction(input: unknown) {
  const user = await requireRole(["HALL_MANAGER"]);
  return run(() => recordBalancePaid(user, input));
}

export async function setPayoutAccountAction(input: unknown) {
  const user = await requireRole(["HALL_MANAGER"]);
  return run(() => setPayoutAccount(user, input));
}
