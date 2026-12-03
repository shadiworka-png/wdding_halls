"use server";

import { revalidatePath } from "next/cache";
import { t } from "@/lib/i18n";
import type { Messages } from "@/messages/ar";
import { idSchema } from "@/lib/validation/hall";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { BookingError } from "@/server/bookings/service";
import { EngagementError } from "./errors";
import {
  flagReview,
  moderateHallPhoto,
  moderateReview,
  replyToReview,
  submitReview,
} from "@/server/reviews/service";
import { setFavourite } from "@/server/favourites/service";
import { sendMessage } from "@/server/chat/service";
import {
  decideReschedule,
  requestReschedule,
  withdrawReschedule,
} from "@/server/bookings/reschedule";

/**
 * Server actions of Phase 8. Each checks the role on the server
 * (requireRole) and leaves every rule to the service it calls, which checks
 * ownership and state again.
 */
type ErrorKey = keyof Messages["errors"];
export type EngagementActionResult =
  { ok: true } | { ok: false; error: ErrorKey; fieldErrors?: Record<string, ErrorKey> };

function errorKey(key: string): ErrorKey {
  return (key in t.errors ? key : "generic") as ErrorKey;
}

async function run(fn: () => Promise<unknown>): Promise<EngagementActionResult> {
  try {
    await fn();
    return { ok: true };
  } catch (e) {
    if (e instanceof EngagementError || e instanceof BookingError) {
      const fieldErrors = e.fieldErrors
        ? Object.fromEntries(Object.entries(e.fieldErrors).map(([k, v]) => [k, errorKey(v)]))
        : undefined;
      return { ok: false, error: errorKey(e.code), fieldErrors };
    }
    throw e;
  }
}

async function bookingCode(bookingId: string) {
  const b = await prisma.booking.findUnique({ where: { id: bookingId }, select: { code: true } });
  return b?.code;
}

function refreshBooking(code?: string) {
  if (code) {
    revalidatePath(`/account/bookings/${code}`);
    revalidatePath(`/hall-dashboard/bookings/${code}`);
  }
  revalidatePath("/account");
  revalidatePath("/hall-dashboard", "layout");
}

// ─── Reviews ─────────────────────────────────────────────────────────────

/** C-12. FormData: bookingId, rating, sub_<aspect>, comment, photos (files). */
export async function submitReviewAction(form: FormData): Promise<EngagementActionResult> {
  const user = await requireRole(["CUSTOMER"]);
  const settings = await getSettings();
  return run(async () => {
    const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
    if (files.length > settings.reviewMaxPhotos) throw new EngagementError("tooManyPhotos");
    for (const f of files)
      if (f.size > settings.maxPhotoBytes) throw new EngagementError("fileTooLarge");
    const photos = await Promise.all(
      files.map(async (f) => ({ bytes: new Uint8Array(await f.arrayBuffer()), name: f.name })),
    );
    const sub = (k: string) => form.get(`sub_${k}`);
    const input = {
      bookingId: form.get("bookingId"),
      rating: form.get("rating"),
      subRatings: {
        cleanliness: sub("cleanliness"),
        service: sub("service"),
        value: sub("value"),
        location: sub("location"),
      },
      comment: form.get("comment") ?? "",
    };
    const review = await submitReview(user, input, photos, settings);
    const hall = await prisma.hall.findUnique({
      where: { id: review.hallId },
      select: { slug: true },
    });
    refreshBooking(await bookingCode(review.bookingId));
    if (hall) revalidatePath(`/halls/${hall.slug}`);
    revalidatePath("/halls");
  });
}

export async function replyToReviewAction(input: unknown): Promise<EngagementActionResult> {
  const user = await requireRole(["HALL_MANAGER"]);
  return run(async () => {
    await replyToReview(user, input);
    revalidatePath("/hall-dashboard/reviews");
    revalidatePath("/halls/[slug]", "page");
  });
}

export async function flagReviewAction(input: unknown): Promise<EngagementActionResult> {
  const user = await requireRole(["HALL_MANAGER"]);
  return run(async () => {
    await flagReview(user, input);
    revalidatePath("/hall-dashboard/reviews");
    revalidatePath("/admin", "layout");
  });
}

export async function moderateReviewAction(input: unknown): Promise<EngagementActionResult> {
  const user = await requireRole(["ADMIN"]);
  return run(async () => {
    await moderateReview(user, input);
    revalidatePath("/admin", "layout");
    revalidatePath("/halls", "layout");
  });
}

export async function moderatePhotoAction(input: unknown): Promise<EngagementActionResult> {
  const user = await requireRole(["ADMIN"]);
  return run(async () => {
    await moderateHallPhoto(user, input);
    revalidatePath("/admin", "layout");
    revalidatePath("/halls", "layout");
    revalidatePath("/", "page");
  });
}

// ─── Favourites ──────────────────────────────────────────────────────────

export async function setFavouriteAction(input: unknown): Promise<EngagementActionResult> {
  const user = await requireRole(["CUSTOMER"]);
  return run(async () => {
    await setFavourite(user, input);
    revalidatePath("/account/favourites");
  });
}

// ─── Chat ────────────────────────────────────────────────────────────────

export async function sendMessageAction(input: unknown): Promise<EngagementActionResult> {
  const user = await requireRole(["CUSTOMER", "HALL_MANAGER", "HALL_STAFF"]);
  const settings = await getSettings();
  return run(async () => {
    const m = await sendMessage(user, input, settings);
    refreshBooking(await bookingCode(m.bookingId));
  });
}

// ─── Reschedule ──────────────────────────────────────────────────────────

export async function requestRescheduleAction(input: unknown): Promise<EngagementActionResult> {
  const user = await requireRole(["CUSTOMER"]);
  const settings = await getSettings();
  return run(async () => {
    const r = await requestReschedule(user, input, settings);
    refreshBooking(await bookingCode(r.bookingId));
    revalidatePath("/halls/[slug]", "page");
  });
}

export async function decideRescheduleAction(input: unknown): Promise<EngagementActionResult> {
  const user = await requireRole(["HALL_MANAGER"]);
  const settings = await getSettings();
  return run(async () => {
    await decideReschedule(user, input, settings);
    refreshBooking();
    revalidatePath("/halls/[slug]", "page");
  });
}

export async function withdrawRescheduleAction(
  requestId: unknown,
): Promise<EngagementActionResult> {
  const user = await requireRole(["CUSTOMER"]);
  const id = idSchema.parse(requestId);
  return run(async () => {
    await withdrawReschedule(user, { requestId: id });
    refreshBooking();
    revalidatePath("/halls/[slug]", "page");
  });
}
