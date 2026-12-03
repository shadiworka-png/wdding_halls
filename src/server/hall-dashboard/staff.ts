import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fmt, t } from "@/lib/i18n";
import {
  staffInviteSchema,
  staffLinkSchema,
  staffRemoveSchema,
} from "@/lib/validation/hall-dashboard";
import { writeAudit } from "@/server/audit";
import { notify } from "@/server/notifications/notify";
import { DashboardError, type Actor } from "./access";
import { parseOrThrow } from "./parse";

/**
 * H-14: a manager invites staff (receptionists etc.) to some of their halls.
 * Staff sign in with their mobile number and a one-time code, so an invite
 * creates (or reuses) a HALL_STAFF account for that number. A number that
 * already belongs to a customer, manager or admin account is refused: one
 * account has one role. Staff see bookings and the calendar of their halls
 * and may block dates only when granted; never finances or hall data.
 */
function assertManager(actor: Actor) {
  if (actor.status !== "ACTIVE" || actor.role !== "HALL_MANAGER")
    throw new DashboardError("forbidden");
}

export async function inviteStaff(actor: Actor, input: unknown) {
  assertManager(actor);
  const data = parseOrThrow(staffInviteSchema, input);
  return prisma.$transaction(async (tx) => {
    const halls = await tx.hall.findMany({
      where: { id: { in: data.hallIds }, managerId: actor.id },
      select: { id: true, name: true },
    });
    if (halls.length !== data.hallIds.length) throw new DashboardError("notFound");

    let user = await tx.user.findUnique({
      where: { phone: data.phone },
      select: { id: true, role: true },
    });
    if (user && user.role !== "HALL_STAFF")
      throw new DashboardError("phoneOtherRole", { phone: "phoneOtherRole" });
    if (!user) {
      try {
        user = await tx.user.create({
          data: { name: data.name, phone: data.phone, role: "HALL_STAFF" },
          select: { id: true, role: true },
        });
      } catch (e) {
        if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002")
          throw new DashboardError("phoneOtherRole", { phone: "phoneOtherRole" });
        throw e;
      }
    }
    for (const hall of halls) {
      await tx.hallStaff.upsert({
        where: { hallId_userId: { hallId: hall.id, userId: user.id } },
        update: { canBlockDates: data.canBlockDates },
        create: { hallId: hall.id, userId: user.id, canBlockDates: data.canBlockDates },
      });
    }
    await writeAudit(tx, {
      actorId: actor.id,
      action: "STAFF_INVITED",
      entityType: "User",
      entityId: user.id,
      after: { hallIds: halls.map((h) => h.id), canBlockDates: data.canBlockDates },
    });
    await notify(tx, {
      userIds: [user.id],
      type: "STAFF_INVITED",
      title: t.notifications.staffInvitedTitle,
      body: fmt(t.notifications.staffInvitedBody, { halls: halls.map((h) => h.name).join("، ") }),
      payload: { href: "/hall-dashboard" },
    });
    return { userId: user.id };
  });
}

/** Loads a staff assignment on one of the manager's halls. */
async function ownLink(actor: Actor, staffId: string) {
  assertManager(actor);
  const link = await prisma.hallStaff.findFirst({
    where: { id: staffId, hall: { managerId: actor.id } },
    select: { id: true, hallId: true, userId: true, canBlockDates: true },
  });
  if (!link) throw new DashboardError("notFound");
  return link;
}

export async function updateStaffLink(actor: Actor, input: unknown) {
  const data = parseOrThrow(staffLinkSchema, input);
  const link = await ownLink(actor, data.staffId);
  await prisma.$transaction([
    prisma.hallStaff.update({
      where: { id: link.id },
      data: { canBlockDates: data.canBlockDates },
    }),
    prisma.auditLog.create({
      data: {
        actorId: actor.id,
        action: "STAFF_UPDATED",
        entityType: "User",
        entityId: link.userId,
        before: { hallId: link.hallId, canBlockDates: link.canBlockDates },
        after: { hallId: link.hallId, canBlockDates: data.canBlockDates },
      },
    }),
  ]);
}

export async function removeStaffLink(actor: Actor, input: unknown) {
  const data = parseOrThrow(staffRemoveSchema, input);
  const link = await ownLink(actor, data.staffId);
  await prisma.$transaction([
    prisma.hallStaff.delete({ where: { id: link.id } }),
    prisma.auditLog.create({
      data: {
        actorId: actor.id,
        action: "STAFF_REMOVED",
        entityType: "User",
        entityId: link.userId,
        before: { hallId: link.hallId, canBlockDates: link.canBlockDates },
      },
    }),
  ]);
}

/** The manager's staff, one entry per person with their hall assignments. */
export async function listStaff(actor: Actor) {
  assertManager(actor);
  const links = await prisma.hallStaff.findMany({
    where: { hall: { managerId: actor.id } },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      canBlockDates: true,
      hall: { select: { id: true, name: true } },
      user: { select: { id: true, name: true, phone: true, status: true, phoneVerifiedAt: true } },
    },
  });
  const people = new Map<
    string,
    {
      user: (typeof links)[number]["user"];
      links: { id: string; hall: { id: string; name: string }; canBlockDates: boolean }[];
    }
  >();
  for (const l of links) {
    const p = people.get(l.user.id) ?? { user: l.user, links: [] };
    p.links.push({ id: l.id, hall: l.hall, canBlockDates: l.canBlockDates });
    people.set(l.user.id, p);
  }
  return [...people.values()];
}
