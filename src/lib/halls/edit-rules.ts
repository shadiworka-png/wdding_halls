/**
 * Re-approval rule (CLAUDE.md, SPEC §4.1). Pure.
 *
 * Before approval (DRAFT / NEEDS_CHANGES) every edit applies at once.
 * After approval, edits to SENSITIVE fields (name, location, capacity, legal
 * documents) do not change the live hall: they are stored as pendingChanges
 * for the admin to re-approve, while the approved version stays public.
 * Photos, prices, description, policies and facilities go live at once.
 */
import { hasBeenApproved, type HallStatusValue } from "./status";

export const SENSITIVE_FIELDS = [
  "name",
  "city",
  "area",
  "lat",
  "lng",
  "capacityMin",
  "capacityMax",
] as const;
export type SensitiveField = (typeof SENSITIVE_FIELDS)[number];

export type HallContent = {
  name: string;
  type: "MEN" | "WOMEN" | "MIXED" | "OUTDOOR";
  description: string;
  policies: string;
  city: string;
  area: string;
  lat: number | null;
  lng: number | null;
  capacityMin: number;
  capacityMax: number;
  amenities: string[];
};

export type PendingChanges = {
  /** Requested new values for sensitive fields. */
  fields: Partial<Pick<HallContent, SensitiveField>>;
  /** Ids of uploaded documents waiting for verification. */
  documentIds: string[];
  requestedAt: string;
};

export function isSensitiveField(key: string): key is SensitiveField {
  return (SENSITIVE_FIELDS as readonly string[]).includes(key);
}

export function emptyPending(now: Date): PendingChanges {
  return { fields: {}, documentIds: [], requestedAt: now.toISOString() };
}

export function hasPending(p: PendingChanges | null | undefined): p is PendingChanges {
  return !!p && (Object.keys(p.fields).length > 0 || p.documentIds.length > 0);
}

/** Reads the JSON column defensively. */
export function parsePending(value: unknown): PendingChanges | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Partial<PendingChanges>;
  const p: PendingChanges = {
    fields: v.fields && typeof v.fields === "object" ? v.fields : {},
    documentIds: Array.isArray(v.documentIds)
      ? v.documentIds.filter((x) => typeof x === "string")
      : [],
    requestedAt: typeof v.requestedAt === "string" ? v.requestedAt : new Date(0).toISOString(),
  };
  return hasPending(p) ? p : null;
}

export type EditPlan = {
  /** Applied to the hall row now. */
  apply: Partial<HallContent>;
  /** New value of pendingChanges (null = none). */
  pending: PendingChanges | null;
  /** True when this edit added something for the admin to review. */
  needsReview: boolean;
};

export function planHallEdit(
  status: HallStatusValue,
  current: HallContent,
  patch: Partial<HallContent>,
  existingPending: PendingChanges | null,
  now: Date = new Date(),
): EditPlan {
  if (!hasBeenApproved(status)) {
    return { apply: patch, pending: existingPending, needsReview: false };
  }
  const apply: Partial<HallContent> = {};
  const pending: PendingChanges = existingPending
    ? { ...existingPending, fields: { ...existingPending.fields } }
    : emptyPending(now);
  let needsReview = false;

  for (const [key, value] of Object.entries(patch) as [keyof HallContent, unknown][]) {
    if (isSensitiveField(key)) {
      const pf = pending.fields as Record<string, unknown>;
      if (value === current[key]) {
        // Back to the live value: nothing left to review for this field.
        delete pf[key];
      } else if (pf[key] !== value) {
        pf[key] = value;
        needsReview = true;
      }
    } else {
      (apply as Record<string, unknown>)[key] = value;
    }
  }
  if (needsReview) pending.requestedAt = now.toISOString();
  return { apply, pending: hasPending(pending) ? pending : null, needsReview };
}

/** The values the hall would have if its pending changes were approved. */
export function withPending(current: HallContent, pending: PendingChanges | null): HallContent {
  return pending ? { ...current, ...pending.fields } : current;
}
