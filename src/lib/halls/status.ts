/**
 * Hall status machine (docs/SPEC.md §4.1). Pure: no I/O, shared by server
 * code and UI. Every status change in the app goes through nextHallStatus().
 *
 *   DRAFT ─submit─► UNDER_REVIEW ─approve─► APPROVED
 *   NEEDS_CHANGES ─submit─┘   │ ├─reject──► REJECTED (terminal)
 *                             │ └─request changes─► NEEDS_CHANGES
 *   APPROVED ─suspend─► SUSPENDED ─reactivate─► APPROVED
 *   APPROVED ─hide────► HIDDEN    ─reactivate─► APPROVED
 *
 * Only APPROVED halls are public.
 */
export const HALL_STATUSES = [
  "DRAFT",
  "UNDER_REVIEW",
  "NEEDS_CHANGES",
  "APPROVED",
  "REJECTED",
  "SUSPENDED",
  "HIDDEN",
] as const;
export type HallStatusValue = (typeof HALL_STATUSES)[number];

export const HALL_ACTIONS = [
  "SUBMIT",
  "APPROVE",
  "REJECT",
  "REQUEST_CHANGES",
  "SUSPEND",
  "HIDE",
  "REACTIVATE",
] as const;
export type HallAction = (typeof HALL_ACTIONS)[number];
export type AdminHallAction = Exclude<HallAction, "SUBMIT">;

type Rule = { from: readonly HallStatusValue[]; to: HallStatusValue; by: "HALL_MANAGER" | "ADMIN" };

export const HALL_TRANSITIONS: Record<HallAction, Rule> = {
  SUBMIT: { from: ["DRAFT", "NEEDS_CHANGES"], to: "UNDER_REVIEW", by: "HALL_MANAGER" },
  APPROVE: { from: ["UNDER_REVIEW"], to: "APPROVED", by: "ADMIN" },
  REJECT: { from: ["UNDER_REVIEW"], to: "REJECTED", by: "ADMIN" },
  REQUEST_CHANGES: { from: ["UNDER_REVIEW"], to: "NEEDS_CHANGES", by: "ADMIN" },
  SUSPEND: { from: ["APPROVED", "HIDDEN"], to: "SUSPENDED", by: "ADMIN" },
  HIDE: { from: ["APPROVED"], to: "HIDDEN", by: "ADMIN" },
  REACTIVATE: { from: ["SUSPENDED", "HIDDEN"], to: "APPROVED", by: "ADMIN" },
};

/** Admin actions that must carry a written reason or note. */
export const NOTE_REQUIRED: ReadonlySet<HallAction> = new Set([
  "REJECT",
  "REQUEST_CHANGES",
  "SUSPEND",
]);

export type TransitionResult =
  { ok: true; to: HallStatusValue } | { ok: false; reason: "FORBIDDEN" | "INVALID_TRANSITION" };

export function nextHallStatus(
  current: HallStatusValue,
  action: HallAction,
  actorRole: string,
): TransitionResult {
  const rule = HALL_TRANSITIONS[action];
  if (rule.by !== actorRole) return { ok: false, reason: "FORBIDDEN" };
  if (!rule.from.includes(current)) return { ok: false, reason: "INVALID_TRANSITION" };
  return { ok: true, to: rule.to };
}

/** Admin actions available for a hall in this status (for the review UI). */
export function adminActionsFor(status: HallStatusValue): AdminHallAction[] {
  return (Object.keys(HALL_TRANSITIONS) as HallAction[]).filter(
    (a): a is AdminHallAction =>
      HALL_TRANSITIONS[a].by === "ADMIN" && HALL_TRANSITIONS[a].from.includes(status),
  );
}

export function isPublicStatus(status: HallStatusValue): boolean {
  return status === "APPROVED";
}

/** Statuses in which the manager may change hall data. Locked while under review and after rejection. */
export function managerCanEdit(status: HallStatusValue): boolean {
  return ["DRAFT", "NEEDS_CHANGES", "APPROVED", "SUSPENDED", "HIDDEN"].includes(status);
}

/** A hall that has passed review: sensitive edits now need re-approval. */
export function hasBeenApproved(status: HallStatusValue): boolean {
  return status === "APPROVED" || status === "SUSPENDED" || status === "HIDDEN";
}
