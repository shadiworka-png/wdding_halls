import "server-only";
import type { Prisma, PrismaClient, Role, UserStatus } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import {
  can,
  hallAccessFor,
  type HallAccess,
  type HallCapability,
} from "@/lib/hall-dashboard/permissions";

/**
 * Server-side access checks for the hall dashboard (Phase 5). Every service
 * function starts here: the hall must be the manager's own, or one the staff
 * member is assigned to, and the capability must be allowed (permissions.ts).
 * "Not yours" and "missing" give the same answer so other halls stay hidden.
 */
export type Actor = { id: string; role: Role; status: UserStatus };
export type Db = PrismaClient | Prisma.TransactionClient;

export type DashboardErrorCode =
  | "forbidden"
  | "notFound"
  | "validation"
  | "pastDate"
  | "dateOutOfRange"
  | "slotTaken"
  | "alreadyClosed"
  | "notBlocked"
  | "hallRequired"
  | "phoneOtherRole"
  | "balanceNotDue";

export class DashboardError extends Error {
  constructor(
    public readonly code: DashboardErrorCode,
    public readonly fieldErrors?: Record<string, string>,
  ) {
    super(code);
    this.name = "DashboardError";
  }
}

/** Halls this user works on: a manager's own halls, or a staff member's assigned halls. */
export function hallScope(actor: { id: string; role: string }): Prisma.HallWhereInput {
  if (actor.role === "HALL_MANAGER") return { managerId: actor.id };
  if (actor.role === "HALL_STAFF") return { staff: { some: { userId: actor.id } } };
  return { id: "__none__" };
}

export async function loadHallAccess(
  db: Db,
  actor: Actor,
  hallId: string,
): Promise<{
  hall: { id: string; name: string; managerId: string; status: string };
  access: HallAccess;
}> {
  const hall = await db.hall.findUnique({
    where: { id: hallId },
    select: {
      id: true,
      name: true,
      managerId: true,
      status: true,
      staff: { where: { userId: actor.id }, select: { userId: true, canBlockDates: true } },
    },
  });
  const access = hall ? hallAccessFor(actor, hall, hall.staff[0]) : null;
  if (!hall || !access) throw new DashboardError("notFound");
  return {
    hall: { id: hall.id, name: hall.name, managerId: hall.managerId, status: hall.status },
    access,
  };
}

/** Loads the hall and checks one capability; staff without it get "forbidden". */
export async function requireHallCapability(
  db: Db,
  actor: Actor,
  hallId: string,
  capability: HallCapability,
) {
  const result = await loadHallAccess(db, actor, hallId);
  if (!can(result.access, capability)) throw new DashboardError("forbidden");
  return result;
}

/** The halls a user can see in the dashboard, each with what they may do there. */
export async function listDashboardHalls(actor: Actor) {
  if (actor.status !== "ACTIVE") return [];
  const halls = await prisma.hall.findMany({
    where: hallScope(actor),
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      name: true,
      slug: true,
      city: true,
      area: true,
      status: true,
      managerId: true,
      pendingChanges: true,
      staff: { where: { userId: actor.id }, select: { userId: true, canBlockDates: true } },
    },
  });
  return halls.flatMap(({ staff, ...h }) => {
    const access = hallAccessFor(actor, h, staff[0]);
    return access ? [{ ...h, access }] : [];
  });
}

export type DashboardHall = Awaited<ReturnType<typeof listDashboardHalls>>[number];
