import "server-only";
import type { Role, UserStatus } from "@prisma/client";
import type { z } from "zod";

/**
 * Errors of the site admin services (Phase 6). Codes are keys of `errors` in
 * messages/ar.ts; field errors carry message keys too.
 */
export type AdminActor = { id: string; role: Role; status: UserStatus };

export type AdminErrorCode =
  | "forbidden"
  | "notFound"
  | "validation"
  | "receiptAlreadyReviewed"
  | "notDue"
  | "refundPending"
  | "disputeOpen"
  | "nothingToRelease"
  | "refundAlreadySent"
  | "amountTooHigh"
  | "cannotSuspendSelf"
  | "cannotSuspendAdmin"
  | "accountDeleted"
  | "placeInUse"
  | "notDisputable"
  | "disputeResolved"
  | "actionNotAllowed";

export class AdminError extends Error {
  constructor(
    public readonly code: AdminErrorCode,
    public readonly fieldErrors?: Record<string, string>,
    public readonly detail?: string,
  ) {
    super(code);
    this.name = "AdminError";
  }
}

/** Every admin service starts here: an ACTIVE admin, checked on the server. */
export function assertAdmin(actor: AdminActor) {
  if (actor.role !== "ADMIN" || actor.status !== "ACTIVE") throw new AdminError("forbidden");
}

export function parseOrThrow<S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.length ? issue.path.join(".") : "form";
    fieldErrors[key] ??= issue.message;
  }
  throw new AdminError("validation", fieldErrors);
}
