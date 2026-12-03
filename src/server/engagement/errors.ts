import "server-only";
import type { Role, UserStatus } from "@prisma/client";
import type { z } from "zod";

/**
 * Errors of the Phase 8 services (reviews, favourites, chat, reschedule).
 * Codes are keys of `errors` in messages/ar.ts; field errors carry keys too.
 */
export type EngagementActor = { id: string; role: Role; status: UserStatus };

export type EngagementErrorCode =
  | "forbidden"
  | "notFound"
  | "validation"
  | "notCompleted"
  | "alreadyReviewed"
  | "reviewWindowClosed"
  | "alreadyReplied"
  | "alreadyFlagged"
  | "notFlagged"
  | "tooManyPhotos"
  | "fileEmpty"
  | "fileTooLarge"
  | "fileType"
  | "hallNotBookable"
  | "chatClosed"
  | "tooManyMessages"
  | "notConfirmed"
  | "tooLateToReschedule"
  | "rescheduleUsed"
  | "reschedulePending"
  | "sameSlot"
  | "dateOutOfRange"
  | "periodNotOffered"
  | "slotUnavailable"
  | "rescheduleClosed";

export class EngagementError extends Error {
  constructor(
    public readonly code: EngagementErrorCode,
    public readonly fieldErrors?: Record<string, string>,
  ) {
    super(code);
    this.name = "EngagementError";
  }
}

export function assertActive(actor: EngagementActor) {
  if (actor.status !== "ACTIVE") throw new EngagementError("forbidden");
}

export function parseOrThrow<S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.length ? issue.path.join(".") : "form";
    fieldErrors[key] ??= issue.message;
  }
  throw new EngagementError("validation", fieldErrors);
}
