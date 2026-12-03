import "server-only";
import { randomBytes, randomUUID } from "node:crypto";
import { Prisma, type Hall, type PrismaClient, type Role, type UserStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { checkUpload } from "@/lib/files";
import { fmt, t } from "@/lib/i18n";
import { missingSteps } from "@/lib/halls/completeness";
import {
  hasPending,
  parsePending,
  planHallEdit,
  type HallContent,
  type PendingChanges,
} from "@/lib/halls/edit-rules";
import {
  hasBeenApproved,
  managerCanEdit,
  nextHallStatus,
  type HallAction,
} from "@/lib/halls/status";
import {
  adminDecisionSchema,
  basicsSchema,
  capacitySchema,
  documentKindSchema,
  facilitiesSchema,
  locationSchema,
  pendingDecisionSchema,
  photoMoveSchema,
  pricesSchema,
} from "@/lib/validation/hall";
import { writeAudit } from "@/server/audit";
import { activeAdminIds, notify } from "@/server/notifications/notify";
import type { Settings } from "@/server/settings/defaults";
import { getStorage, keyFromPublicUrl, publicUrlForKey } from "@/server/storage";

/**
 * Hall onboarding and approval (Phase 2). Every rule is enforced here, on the
 * server, whatever the UI shows:
 *  - only the hall's own HALL_MANAGER can change hall content (admins never);
 *  - admins only move the hall through the status machine;
 *  - sensitive edits after approval wait for re-approval;
 *  - every admin action writes an AuditLog row and notifies the manager.
 */
export type Actor = { id: string; role: Role; status: UserStatus };

export type HallErrorCode =
  | "forbidden"
  | "notFound"
  | "notEditable"
  | "invalidTransition"
  | "incomplete"
  | "invalidCity"
  | "invalidArea"
  | "invalidAmenity"
  | "tooManyPhotos"
  | "fileEmpty"
  | "fileTooLarge"
  | "fileType"
  | "documentLocked"
  | "nothingPending"
  | "validation";

export class HallError extends Error {
  constructor(
    public readonly code: HallErrorCode,
    public readonly fieldErrors?: Record<string, string>,
  ) {
    super(code);
    this.name = "HallError";
  }
}

type Db = PrismaClient;

function parseOrThrow<S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const field = String(issue.path[0] ?? "form");
    fieldErrors[field] ??= issue.message;
  }
  throw new HallError("validation", fieldErrors);
}

function assertActive(actor: Actor) {
  if (actor.status !== "ACTIVE") throw new HallError("forbidden");
}

/** The hall, only if the actor is its manager. Admins, staff and other managers are refused. */
async function loadOwnHall(db: Db, actor: Actor, hallId: string): Promise<Hall> {
  assertActive(actor);
  if (actor.role !== "HALL_MANAGER") throw new HallError("forbidden");
  const hall = await db.hall.findUnique({ where: { id: hallId } });
  // Same answer for "missing" and "not yours": do not reveal other halls.
  if (!hall || hall.managerId !== actor.id) throw new HallError("notFound");
  return hall;
}

async function loadEditableHall(db: Db, actor: Actor, hallId: string) {
  const hall = await loadOwnHall(db, actor, hallId);
  if (!managerCanEdit(hall.status)) throw new HallError("notEditable");
  return hall;
}

function assertAdmin(actor: Actor) {
  assertActive(actor);
  if (actor.role !== "ADMIN") throw new HallError("forbidden");
}

export function contentOf(hall: Hall): HallContent {
  return {
    name: hall.name,
    type: hall.type,
    description: hall.description,
    policies: hall.policies,
    city: hall.city,
    area: hall.area,
    lat: hall.lat,
    lng: hall.lng,
    capacityMin: hall.capacityMin,
    capacityMax: hall.capacityMax,
    amenities: hall.amenities,
  };
}

function pendingJson(p: PendingChanges | null) {
  return p ? (p as unknown as Prisma.InputJsonValue) : Prisma.DbNull;
}

function newSlug() {
  return `hall-${randomBytes(5).toString("hex")}`;
}

// ─── Manager: application and content ────────────────────────────────────

export async function createHallDraft(actor: Actor, input: unknown, db: Db = prisma) {
  assertActive(actor);
  if (actor.role !== "HALL_MANAGER") throw new HallError("forbidden");
  const data = parseOrThrow(basicsSchema, input);
  return db.$transaction(async (tx) => {
    const hall = await tx.hall.create({
      data: {
        ...data,
        managerId: actor.id,
        slug: newSlug(),
        city: "",
        area: "",
        capacityMin: 0,
        capacityMax: 0,
        status: "DRAFT",
      },
    });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "HALL_CREATED",
      entityType: "Hall",
      entityId: hall.id,
      after: { name: hall.name, status: hall.status },
    });
    return hall;
  });
}

export type ContentStep = "basics" | "location" | "capacity" | "facilities";

function parseStep(step: ContentStep, input: unknown, settings: Settings): Partial<HallContent> {
  switch (step) {
    case "basics":
      return parseOrThrow(basicsSchema, input);
    case "location": {
      const v = parseOrThrow(locationSchema, input);
      const city = settings.cities.find((c) => c.name === v.city);
      if (!city) throw new HallError("validation", { city: "invalidCity" });
      if (!city.areas.includes(v.area)) throw new HallError("validation", { area: "invalidArea" });
      return v;
    }
    case "capacity":
      return parseOrThrow(capacitySchema, input);
    case "facilities": {
      const v = parseOrThrow(facilitiesSchema, input);
      const unknown = v.amenities.filter((a) => !settings.amenities.includes(a));
      if (unknown.length) throw new HallError("validation", { amenities: "invalidAmenity" });
      return { amenities: [...new Set(v.amenities)] };
    }
  }
}

/**
 * Saves one step of hall content. Returns whether the change now waits for
 * admin re-approval (sensitive field on an approved hall).
 */
export async function updateHallContent(
  actor: Actor,
  hallId: string,
  step: ContentStep,
  input: unknown,
  settings: Settings,
  db: Db = prisma,
): Promise<{ needsReview: boolean }> {
  const hall = await loadEditableHall(db, actor, hallId);
  const patch = parseStep(step, input, settings);
  const plan = planHallEdit(hall.status, contentOf(hall), patch, parsePending(hall.pendingChanges));

  await db.$transaction(async (tx) => {
    await tx.hall.update({
      where: { id: hall.id },
      data: { ...plan.apply, pendingChanges: pendingJson(plan.pending) },
    });
    if (plan.needsReview) {
      await writeAudit(tx, {
        actorId: actor.id,
        action: "HALL_CHANGES_SUBMITTED",
        entityType: "Hall",
        entityId: hall.id,
        after: plan.pending as unknown as Prisma.InputJsonValue,
      });
      await notify(tx, {
        userIds: await activeAdminIds(tx),
        type: "HALL_CHANGES_SUBMITTED",
        title: t.notifications.hallChangesTitle,
        body: fmt(t.notifications.hallChangesBody, { hall: hall.name }),
        payload: { hallId: hall.id },
      });
    }
  });
  return { needsReview: plan.needsReview };
}

/** Prices go live at once (not sensitive). Replaces the whole price grid. */
export async function saveHallPrices(
  actor: Actor,
  hallId: string,
  input: unknown,
  db: Db = prisma,
) {
  const hall = await loadEditableHall(db, actor, hallId);
  const rows = parseOrThrow(pricesSchema, input);
  await db.$transaction([
    db.pricing.deleteMany({ where: { hallId: hall.id } }),
    db.pricing.createMany({ data: rows.map((r) => ({ ...r, hallId: hall.id })) }),
  ]);
}

// ─── Manager: photos (public) ────────────────────────────────────────────

export async function addHallPhoto(
  actor: Actor,
  hallId: string,
  bytes: Uint8Array,
  settings: Settings,
  db: Db = prisma,
) {
  const hall = await loadEditableHall(db, actor, hallId);
  const count = await db.hallPhoto.count({ where: { hallId: hall.id } });
  if (count >= settings.maxHallPhotos) throw new HallError("tooManyPhotos");
  const check = checkUpload(bytes, "photo", settings.maxPhotoBytes);
  if (!check.ok) throw new HallError(check.error);

  const key = `public/halls/${hall.id}/photos/${randomUUID()}.${check.type.ext}`;
  const storage = getStorage();
  await storage.put(key, bytes, check.type.mime);
  try {
    const last = await db.hallPhoto.findFirst({
      where: { hallId: hall.id },
      orderBy: { order: "desc" },
      select: { order: true },
    });
    return await db.hallPhoto.create({
      data: {
        hallId: hall.id,
        url: publicUrlForKey(key),
        alt: hall.name,
        order: (last?.order ?? -1) + 1,
      },
    });
  } catch (e) {
    await storage.delete(key);
    throw e;
  }
}

export async function removeHallPhoto(
  actor: Actor,
  hallId: string,
  photoId: string,
  db: Db = prisma,
) {
  const hall = await loadEditableHall(db, actor, hallId);
  const photo = await db.hallPhoto.findFirst({ where: { id: photoId, hallId: hall.id } });
  if (!photo) throw new HallError("notFound");
  await db.hallPhoto.delete({ where: { id: photo.id } });
  const key = keyFromPublicUrl(photo.url);
  if (key) await getStorage().delete(key);
}

export async function moveHallPhoto(actor: Actor, input: unknown, db: Db = prisma) {
  const { hallId, photoId, direction } = parseOrThrow(photoMoveSchema, input);
  const hall = await loadEditableHall(db, actor, hallId);
  const photos = await db.hallPhoto.findMany({
    where: { hallId: hall.id },
    orderBy: [{ order: "asc" }, { createdAt: "asc" }],
    select: { id: true },
  });
  const i = photos.findIndex((p) => p.id === photoId);
  if (i === -1) throw new HallError("notFound");
  const j = direction === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= photos.length) return;
  [photos[i], photos[j]] = [photos[j]!, photos[i]!];
  // Rewrite a clean 0..n-1 order.
  await db.$transaction(
    photos.map((p, order) => db.hallPhoto.update({ where: { id: p.id }, data: { order } })),
  );
}

// ─── Manager: legal documents (private, sensitive) ──────────────────────

export async function addHallDocument(
  actor: Actor,
  hallId: string,
  kindInput: unknown,
  file: { bytes: Uint8Array; name: string },
  settings: Settings,
  db: Db = prisma,
) {
  const hall = await loadEditableHall(db, actor, hallId);
  const kind = parseOrThrow(z.object({ kind: documentKindSchema }), { kind: kindInput }).kind;
  const check = checkUpload(file.bytes, "document", settings.maxDocumentBytes);
  if (!check.ok) throw new HallError(check.error);

  const key = `private/halls/${hall.id}/documents/${randomUUID()}.${check.type.ext}`;
  const storage = getStorage();
  await storage.put(key, file.bytes, check.type.mime);
  try {
    return await db.$transaction(async (tx) => {
      const doc = await tx.hallDocument.create({
        data: {
          hallId: hall.id,
          kind,
          fileKey: key,
          fileName: file.name.slice(0, 200),
          mimeType: check.type.mime,
          sizeBytes: file.bytes.length,
        },
      });
      if (hasBeenApproved(hall.status)) {
        // A new legal document on an approved hall needs re-approval.
        const pending = parsePending(hall.pendingChanges) ?? {
          fields: {},
          documentIds: [],
          requestedAt: new Date().toISOString(),
        };
        pending.documentIds = [...pending.documentIds, doc.id];
        pending.requestedAt = new Date().toISOString();
        await tx.hall.update({
          where: { id: hall.id },
          data: { pendingChanges: pendingJson(pending) },
        });
        await writeAudit(tx, {
          actorId: actor.id,
          action: "HALL_CHANGES_SUBMITTED",
          entityType: "Hall",
          entityId: hall.id,
          after: pending as unknown as Prisma.InputJsonValue,
        });
        await notify(tx, {
          userIds: await activeAdminIds(tx),
          type: "HALL_CHANGES_SUBMITTED",
          title: t.notifications.hallChangesTitle,
          body: fmt(t.notifications.hallChangesBody, { hall: hall.name }),
          payload: { hallId: hall.id },
        });
      }
      return doc;
    });
  } catch (e) {
    await storage.delete(key);
    throw e;
  }
}

export async function removeHallDocument(
  actor: Actor,
  hallId: string,
  documentId: string,
  db: Db = prisma,
) {
  const hall = await loadEditableHall(db, actor, hallId);
  const doc = await db.hallDocument.findFirst({ where: { id: documentId, hallId: hall.id } });
  if (!doc) throw new HallError("notFound");
  // A verified document of an approved hall can only be replaced through re-approval.
  if (doc.verifiedAt && hasBeenApproved(hall.status)) throw new HallError("documentLocked");
  await db.$transaction(async (tx) => {
    await tx.hallDocument.delete({ where: { id: doc.id } });
    const pending = parsePending(hall.pendingChanges);
    if (pending?.documentIds.includes(doc.id)) {
      pending.documentIds = pending.documentIds.filter((id) => id !== doc.id);
      await tx.hall.update({
        where: { id: hall.id },
        data: { pendingChanges: pendingJson(hasPending(pending) ? pending : null) },
      });
    }
  });
  await getStorage().delete(doc.fileKey);
}

// ─── Status changes ──────────────────────────────────────────────────────

async function completenessOf(db: Db, hall: Hall) {
  const [priceCount, photoCount, docs] = await Promise.all([
    db.pricing.count({ where: { hallId: hall.id } }),
    db.hallPhoto.count({ where: { hallId: hall.id } }),
    db.hallDocument.findMany({ where: { hallId: hall.id }, select: { kind: true } }),
  ]);
  return { ...contentOf(hall), priceCount, photoCount, documentKinds: docs.map((d) => d.kind) };
}

export async function getHallCompleteness(hall: Hall, settings: Settings, db: Db = prisma) {
  return missingSteps(await completenessOf(db, hall), settings);
}

/** Moves the hall only if its status is still `from` (guards against double clicks and races). */
async function moveStatus(
  tx: Prisma.TransactionClient,
  hall: Hall,
  to: Hall["status"],
  data: Prisma.HallUpdateManyMutationInput,
) {
  const { count } = await tx.hall.updateMany({
    where: { id: hall.id, status: hall.status },
    data: { ...data, status: to },
  });
  if (count !== 1) throw new HallError("invalidTransition");
}

export async function submitHall(
  actor: Actor,
  hallId: string,
  settings: Settings,
  db: Db = prisma,
) {
  const hall = await loadOwnHall(db, actor, hallId);
  const move = nextHallStatus(hall.status, "SUBMIT", actor.role);
  if (!move.ok)
    throw new HallError(move.reason === "FORBIDDEN" ? "forbidden" : "invalidTransition");
  const missing = missingSteps(await completenessOf(db, hall), settings);
  if (missing.length) throw new HallError("incomplete", { steps: missing.join(",") });

  await db.$transaction(async (tx) => {
    await moveStatus(tx, hall, move.to, { submittedAt: new Date(), reviewNote: null });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "HALL_SUBMITTED",
      entityType: "Hall",
      entityId: hall.id,
      before: { status: hall.status },
      after: { status: move.to },
    });
    await notify(tx, {
      userIds: await activeAdminIds(tx),
      type: "HALL_SUBMITTED",
      title: t.notifications.hallSubmittedAdminTitle,
      body: fmt(t.notifications.hallSubmittedAdminBody, { hall: hall.name }),
      payload: { hallId: hall.id },
    });
    await notify(tx, {
      userIds: [hall.managerId],
      type: "HALL_SUBMITTED",
      title: t.notifications.hallSubmittedTitle,
      body: fmt(t.notifications.hallSubmittedBody, { hall: hall.name }),
      payload: { hallId: hall.id },
    });
  });
}

const DECISION_MESSAGES: Record<Exclude<HallAction, "SUBMIT">, { title: string; body: string }> = {
  APPROVE: { title: t.notifications.hallApprovedTitle, body: t.notifications.hallApprovedBody },
  REJECT: { title: t.notifications.hallRejectedTitle, body: t.notifications.hallRejectedBody },
  REQUEST_CHANGES: {
    title: t.notifications.hallNeedsChangesTitle,
    body: t.notifications.hallNeedsChangesBody,
  },
  SUSPEND: { title: t.notifications.hallSuspendedTitle, body: t.notifications.hallSuspendedBody },
  HIDE: { title: t.notifications.hallHiddenTitle, body: t.notifications.hallHiddenBody },
  REACTIVATE: {
    title: t.notifications.hallReactivatedTitle,
    body: t.notifications.hallReactivatedBody,
  },
};

/** Admin review decision. Changes status only; never hall content. */
export async function decideHall(actor: Actor, input: unknown, db: Db = prisma) {
  assertAdmin(actor);
  const { hallId, action, note } = parseOrThrow(adminDecisionSchema, input);
  const hall = await db.hall.findUnique({ where: { id: hallId } });
  if (!hall) throw new HallError("notFound");
  const move = nextHallStatus(hall.status, action, actor.role);
  if (!move.ok)
    throw new HallError(move.reason === "FORBIDDEN" ? "forbidden" : "invalidTransition");

  const now = new Date();
  await db.$transaction(async (tx) => {
    await moveStatus(tx, hall, move.to, {
      reviewNote: note || null,
      ...(action === "APPROVE" ? { approvedAt: now } : {}),
    });
    if (action === "APPROVE") {
      await tx.hallDocument.updateMany({
        where: { hallId: hall.id, verifiedAt: null },
        data: { verifiedAt: now, verifiedById: actor.id },
      });
    }
    await writeAudit(tx, {
      actorId: actor.id,
      action: `HALL_${action}`,
      entityType: "Hall",
      entityId: hall.id,
      before: { status: hall.status, reviewNote: hall.reviewNote },
      after: { status: move.to, reviewNote: note || null },
    });
    const msg = DECISION_MESSAGES[action];
    await notify(tx, {
      userIds: [hall.managerId],
      type: `HALL_${action}`,
      title: msg.title,
      body: fmt(msg.body, { hall: hall.name, note }),
      payload: { hallId: hall.id, note },
    });
  });
}

/** Admin approves or rejects the sensitive changes waiting on an approved hall. */
export async function decidePendingChanges(actor: Actor, input: unknown, db: Db = prisma) {
  assertAdmin(actor);
  const { hallId, approve, note } = parseOrThrow(pendingDecisionSchema, input);
  const hall = await db.hall.findUnique({ where: { id: hallId } });
  if (!hall) throw new HallError("notFound");
  const pending = parsePending(hall.pendingChanges);
  if (!pending) throw new HallError("nothingPending");

  const now = new Date();
  const filesToDelete: string[] = [];
  await db.$transaction(async (tx) => {
    const newDocs = await tx.hallDocument.findMany({
      where: { id: { in: pending.documentIds }, hallId: hall.id },
    });
    if (approve) {
      // New documents replace the verified ones of the same kind.
      const kinds = [...new Set(newDocs.map((d) => d.kind))].filter((k) => k !== "OTHER");
      const replaced = await tx.hallDocument.findMany({
        where: { hallId: hall.id, kind: { in: kinds }, id: { notIn: pending.documentIds } },
      });
      filesToDelete.push(...replaced.map((d) => d.fileKey));
      await tx.hallDocument.deleteMany({ where: { id: { in: replaced.map((d) => d.id) } } });
      await tx.hallDocument.updateMany({
        where: { id: { in: newDocs.map((d) => d.id) } },
        data: { verifiedAt: now, verifiedById: actor.id },
      });
    } else {
      filesToDelete.push(...newDocs.map((d) => d.fileKey));
      await tx.hallDocument.deleteMany({ where: { id: { in: newDocs.map((d) => d.id) } } });
    }
    const { count } = await tx.hall.updateMany({
      // Only if nothing new was requested meanwhile.
      where: { id: hall.id, updatedAt: hall.updatedAt },
      data: {
        ...(approve ? pending.fields : {}),
        pendingChanges: Prisma.DbNull,
        reviewNote: note || null,
      },
    });
    if (count !== 1) throw new HallError("invalidTransition");
    await writeAudit(tx, {
      actorId: actor.id,
      action: approve ? "HALL_CHANGES_APPROVED" : "HALL_CHANGES_REJECTED",
      entityType: "Hall",
      entityId: hall.id,
      before: {
        ...pickFields(hall, Object.keys(pending.fields)),
        documentIds: pending.documentIds,
      },
      after: approve ? { ...pending.fields, note } : { note },
    });
    await notify(tx, {
      userIds: [hall.managerId],
      type: approve ? "HALL_CHANGES_APPROVED" : "HALL_CHANGES_REJECTED",
      title: approve ? t.notifications.changesApprovedTitle : t.notifications.changesRejectedTitle,
      body: fmt(
        approve ? t.notifications.changesApprovedBody : t.notifications.changesRejectedBody,
        {
          hall: hall.name,
          note,
        },
      ),
      payload: { hallId: hall.id, note },
    });
  });
  const storage = getStorage();
  await Promise.all(filesToDelete.map((k) => storage.delete(k)));
}

function pickFields(hall: Hall, keys: string[]): Record<string, Prisma.InputJsonValue | null> {
  const out: Record<string, Prisma.InputJsonValue | null> = {};
  for (const k of keys)
    out[k] = (hall as unknown as Record<string, Prisma.InputJsonValue | null>)[k] ?? null;
  return out;
}
