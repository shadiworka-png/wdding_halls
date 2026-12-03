"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { t } from "@/lib/i18n";
import type { Messages } from "@/messages/ar";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { idSchema } from "@/lib/validation/hall";
import {
  HallError,
  addHallDocument,
  addHallPhoto,
  createHallDraft,
  decideHall,
  decidePendingChanges,
  moveHallPhoto,
  removeHallDocument,
  removeHallPhoto,
  saveHallPrices,
  submitHall,
  updateHallContent,
  type ContentStep,
} from "./service";

/**
 * Server actions for hall onboarding. Each one checks the role on the server
 * (requireRole) and delegates every rule to ./service.
 */
type ErrorKey = keyof Messages["errors"];
export type HallActionResult =
  | { ok: true; needsReview?: boolean }
  | { ok: false; error: ErrorKey; fieldErrors?: Record<string, ErrorKey> };

function errorKey(key: string): ErrorKey {
  return (key in t.errors ? key : "generic") as ErrorKey;
}

async function run(fn: () => Promise<HallActionResult | void>): Promise<HallActionResult> {
  try {
    return (await fn()) ?? { ok: true };
  } catch (e) {
    if (e instanceof HallError) {
      const fieldErrors = e.fieldErrors
        ? Object.fromEntries(
            Object.entries(e.fieldErrors)
              .filter(([k]) => k !== "steps")
              .map(([k, v]) => [k, errorKey(v)]),
          )
        : undefined;
      const first = fieldErrors && Object.values(fieldErrors)[0];
      return { ok: false, error: first ?? errorKey(e.code), fieldErrors };
    }
    throw e;
  }
}

const managerPaths = (hallId: string) => {
  revalidatePath("/hall-dashboard");
  revalidatePath(`/hall-dashboard/halls/${hallId}`, "layout");
  revalidatePath("/halls");
  revalidatePath("/");
};

const adminPaths = (hallId: string) => {
  revalidatePath("/admin", "layout");
  revalidatePath(`/admin/halls/${hallId}`);
  revalidatePath("/halls");
  revalidatePath("/");
};

function fileBytes(
  form: FormData,
  field: string,
): Promise<{ bytes: Uint8Array; name: string } | null> {
  const file = form.get(field);
  if (!(file instanceof File)) return Promise.resolve(null);
  return file.arrayBuffer().then((buf) => ({ bytes: new Uint8Array(buf), name: file.name }));
}

// ─── Manager ─────────────────────────────────────────────────────────────

export async function createHallDraftAction(input: unknown): Promise<HallActionResult> {
  const user = await requireRole(["HALL_MANAGER"]);
  let hallId = "";
  const result = await run(async () => {
    hallId = (await createHallDraft(user, input)).id;
  });
  if (!result.ok) return result;
  revalidatePath("/hall-dashboard");
  redirect(`/hall-dashboard/halls/${hallId}/edit/location`);
}

export async function updateHallStepAction(
  hallId: unknown,
  step: ContentStep,
  input: unknown,
): Promise<HallActionResult> {
  const user = await requireRole(["HALL_MANAGER"]);
  const id = idSchema.parse(hallId);
  const s = z.enum(["basics", "location", "capacity", "facilities"]).parse(step);
  const settings = await getSettings();
  return run(async () => {
    const r = await updateHallContent(user, id, s, input, settings);
    managerPaths(id);
    return { ok: true, needsReview: r.needsReview };
  });
}

export async function saveHallPricesAction(
  hallId: unknown,
  input: unknown,
): Promise<HallActionResult> {
  const user = await requireRole(["HALL_MANAGER"]);
  const id = idSchema.parse(hallId);
  return run(async () => {
    await saveHallPrices(user, id, input);
    managerPaths(id);
  });
}

export async function uploadHallPhotoAction(
  hallId: unknown,
  form: FormData,
): Promise<HallActionResult> {
  const user = await requireRole(["HALL_MANAGER"]);
  const id = idSchema.parse(hallId);
  const settings = await getSettings();
  return run(async () => {
    const file = await fileBytes(form, "file");
    if (!file) throw new HallError("fileEmpty");
    await addHallPhoto(user, id, file.bytes, settings);
    managerPaths(id);
  });
}

export async function removeHallPhotoAction(
  hallId: unknown,
  photoId: unknown,
): Promise<HallActionResult> {
  const user = await requireRole(["HALL_MANAGER"]);
  const id = idSchema.parse(hallId);
  return run(async () => {
    await removeHallPhoto(user, id, idSchema.parse(photoId));
    managerPaths(id);
  });
}

export async function moveHallPhotoAction(input: {
  hallId: string;
  photoId: string;
  direction: "up" | "down";
}): Promise<HallActionResult> {
  const user = await requireRole(["HALL_MANAGER"]);
  return run(async () => {
    await moveHallPhoto(user, input);
    managerPaths(String(input.hallId));
  });
}

export async function uploadHallDocumentAction(
  hallId: unknown,
  form: FormData,
): Promise<HallActionResult> {
  const user = await requireRole(["HALL_MANAGER"]);
  const id = idSchema.parse(hallId);
  const settings = await getSettings();
  return run(async () => {
    const file = await fileBytes(form, "file");
    if (!file) throw new HallError("fileEmpty");
    await addHallDocument(user, id, form.get("kind"), file, settings);
    managerPaths(id);
  });
}

export async function removeHallDocumentAction(
  hallId: unknown,
  documentId: unknown,
): Promise<HallActionResult> {
  const user = await requireRole(["HALL_MANAGER"]);
  const id = idSchema.parse(hallId);
  return run(async () => {
    await removeHallDocument(user, id, idSchema.parse(documentId));
    managerPaths(id);
  });
}

export async function submitHallAction(hallId: unknown): Promise<HallActionResult> {
  const user = await requireRole(["HALL_MANAGER"]);
  const id = idSchema.parse(hallId);
  const settings = await getSettings();
  return run(async () => {
    await submitHall(user, id, settings);
    managerPaths(id);
    revalidatePath("/admin", "layout");
  });
}

// ─── Admin (status only: there is deliberately no admin content-edit action) ──

export async function decideHallAction(input: unknown): Promise<HallActionResult> {
  const user = await requireRole(["ADMIN"]);
  return run(async () => {
    await decideHall(user, input);
    const hallId = String((input as { hallId?: unknown })?.hallId ?? "");
    adminPaths(hallId);
    revalidatePath("/hall-dashboard", "layout");
  });
}

export async function decidePendingChangesAction(input: unknown): Promise<HallActionResult> {
  const user = await requireRole(["ADMIN"]);
  return run(async () => {
    await decidePendingChanges(user, input);
    const hallId = String((input as { hallId?: unknown })?.hallId ?? "");
    adminPaths(hallId);
    revalidatePath("/hall-dashboard", "layout");
  });
}
