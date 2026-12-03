"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { t } from "@/lib/i18n";
import type { Messages } from "@/messages/ar";
import { idSchema } from "@/lib/validation/hall";
import { paymentResultSchema } from "@/lib/validation/booking";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { prisma } from "@/lib/prisma";
import {
  BookingError,
  cancelBooking,
  completeDepositPayment,
  confirmBooking,
  createBooking,
  rejectBooking,
  startDepositPayment,
  submitBankReceipt,
} from "./service";
import { AdminError } from "@/server/admin/errors";
import { openDispute } from "@/server/admin/disputes";

/**
 * Server actions for bookings. Each checks the role on the server
 * (requireRole) and leaves every rule to ./service.
 */
type ErrorKey = keyof Messages["errors"];
export type BookingActionResult =
  { ok: true } | { ok: false; error: ErrorKey; fieldErrors?: Record<string, ErrorKey> };

function errorKey(key: string): ErrorKey {
  return (key in t.errors ? key : "generic") as ErrorKey;
}

async function run(fn: () => Promise<void>): Promise<BookingActionResult> {
  try {
    await fn();
    return { ok: true };
  } catch (e) {
    if (e instanceof BookingError || e instanceof AdminError) {
      const fieldErrors = e.fieldErrors
        ? Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, errorKey(v)]))
        : undefined;
      return { ok: false, error: errorKey(e.code), fieldErrors };
    }
    throw e;
  }
}

function refreshBookingViews(code?: string) {
  revalidatePath("/account");
  if (code) revalidatePath(`/account/bookings/${code}`);
  revalidatePath("/hall-dashboard", "layout");
  revalidatePath("/admin/transactions");
  revalidatePath("/halls/[slug]", "page");
}

// ─── Customer ────────────────────────────────────────────────────────────

export async function createBookingAction(input: unknown): Promise<BookingActionResult> {
  const user = await requireRole(["CUSTOMER"]);
  const settings = await getSettings();
  let code = "";
  const result = await run(async () => {
    code = (await createBooking(user, input, settings)).code;
  });
  if (!result.ok) return result;
  refreshBookingViews(code);
  redirect(`/account/bookings/${code}`);
}

export async function payDepositAction(bookingId: unknown): Promise<BookingActionResult> {
  const user = await requireRole(["CUSTOMER"]);
  const id = idSchema.parse(bookingId);
  const settings = await getSettings();
  let url = "";
  const result = await run(async () => {
    url = (await startDepositPayment(user, id, settings)).checkoutUrl;
  });
  if (!result.ok) return result;
  redirect(url);
}

export async function cancelBookingAction(bookingId: unknown): Promise<BookingActionResult> {
  const user = await requireRole(["CUSTOMER", "HALL_MANAGER", "ADMIN"]);
  const id = idSchema.parse(bookingId);
  const settings = await getSettings();
  return run(async () => {
    await cancelBooking(user, id, settings);
    const b = await prisma.booking.findUnique({ where: { id }, select: { code: true } });
    refreshBookingViews(b?.code);
  });
}

/**
 * Mock gateway only: the mock checkout page reports the customer's choice
 * through the same service call a signed webhook makes.
 */
export async function mockCheckoutAction(input: unknown): Promise<BookingActionResult> {
  const user = await requireRole(["CUSTOMER"]);
  if ((process.env.PAYMENT_PROVIDER ?? "mock") !== "mock") return { ok: false, error: "forbidden" };
  const parsed = paymentResultSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "validation" };
  const { paymentId, outcome } = parsed.data;
  const owner = await prisma.transaction.findFirst({
    where: { gatewayRef: paymentId, type: "DEPOSIT", booking: { customerId: user.id } },
    select: { id: true },
  });
  if (!owner) return { ok: false, error: "notFound" };
  const settings = await getSettings();
  let code = "";
  const result = await run(async () => {
    code = (await completeDepositPayment(paymentId, outcome, settings)).bookingCode;
  });
  if (!result.ok) return result;
  refreshBookingViews(code);
  redirect(`/account/bookings/${code}${outcome === "FAILED" ? "?payment=failed" : ""}`);
}

// ─── Hall ────────────────────────────────────────────────────────────────

export async function confirmBookingAction(bookingId: unknown): Promise<BookingActionResult> {
  const user = await requireRole(["HALL_MANAGER"]);
  const id = idSchema.parse(bookingId);
  const settings = await getSettings();
  return run(async () => {
    await confirmBooking(user, id, settings);
    refreshBookingViews();
  });
}

export async function rejectBookingAction(input: unknown): Promise<BookingActionResult> {
  const user = await requireRole(["HALL_MANAGER"]);
  const settings = await getSettings();
  return run(async () => {
    await rejectBooking(user, input, settings);
    refreshBookingViews();
  });
}

// ─── Bank transfer (C-08) ────────────────────────────────────────────────

export async function uploadBankReceiptAction(
  bookingId: unknown,
  form: FormData,
): Promise<BookingActionResult> {
  const user = await requireRole(["CUSTOMER"]);
  const id = idSchema.parse(bookingId);
  const settings = await getSettings();
  return run(async () => {
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new BookingError("fileEmpty");
    if (file.size > settings.maxDocumentBytes) throw new BookingError("fileTooLarge");
    const bytes = new Uint8Array(await file.arrayBuffer());
    await submitBankReceipt(user, id, { bytes, name: file.name }, settings);
    const b = await prisma.booking.findUnique({ where: { id }, select: { code: true } });
    refreshBookingViews(b?.code);
    revalidatePath("/admin", "layout");
  });
}

// ─── Disputes (A-07): opened by the customer or the hall manager ─────────

export async function openDisputeAction(input: unknown): Promise<BookingActionResult> {
  const user = await requireRole(["CUSTOMER", "HALL_MANAGER"]);
  return run(async () => {
    const dispute = await openDispute(user, input);
    const b = await prisma.booking.findUnique({
      where: { id: dispute.bookingId },
      select: { code: true },
    });
    refreshBookingViews(b?.code);
    revalidatePath("/admin", "layout");
  });
}
