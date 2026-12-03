import "server-only";
import { prisma } from "@/lib/prisma";
import { favouriteSchema } from "@/lib/validation/engagement";
import type { HallCardData } from "@/server/halls/queries";
import {
  EngagementError,
  assertActive,
  parseOrThrow,
  type EngagementActor as Actor,
} from "@/server/engagement/errors";

/**
 * Favourites (C-11). Customers only. A hall can be saved only while it is
 * public (APPROVED); removing always works. Lists show public halls only, so
 * a hall that is later hidden or suspended simply drops out.
 */
export async function setFavourite(actor: Actor, input: unknown) {
  assertActive(actor);
  if (actor.role !== "CUSTOMER") throw new EngagementError("forbidden");
  const { hallId, on } = parseOrThrow(favouriteSchema, input);
  if (!on) {
    await prisma.favourite.deleteMany({ where: { userId: actor.id, hallId } });
    return false;
  }
  const hall = await prisma.hall.findUnique({ where: { id: hallId }, select: { status: true } });
  if (!hall || hall.status !== "APPROVED") throw new EngagementError("hallNotBookable");
  await prisma.favourite.upsert({
    where: { userId_hallId: { userId: actor.id, hallId } },
    update: {},
    create: { userId: actor.id, hallId },
  });
  return true;
}

/** Of these halls, the ones this customer saved. */
export async function favouriteHallIds(userId: string, hallIds?: string[]): Promise<Set<string>> {
  const rows = await prisma.favourite.findMany({
    where: { userId, ...(hallIds ? { hallId: { in: hallIds } } : {}) },
    select: { hallId: true },
  });
  return new Set(rows.map((r) => r.hallId));
}

/** The customer's saved public halls, most recently saved first. */
export async function listFavourites(userId: string): Promise<HallCardData[]> {
  const rows = await prisma.favourite.findMany({
    where: { userId, hall: { status: "APPROVED" } },
    orderBy: { createdAt: "desc" },
    include: {
      hall: {
        include: {
          photos: { where: { status: "VISIBLE" }, orderBy: { order: "asc" }, take: 1 },
          pricing: { orderBy: { price: "asc" }, take: 1 },
        },
      },
    },
  });
  return rows.map(({ hall: h }) => ({
    id: h.id,
    slug: h.slug,
    name: h.name,
    city: h.city,
    area: h.area,
    type: h.type,
    capacityMin: h.capacityMin,
    capacityMax: h.capacityMax,
    ratingAvg: h.ratingAvg,
    ratingCount: h.ratingCount,
    coverUrl: h.photos[0]?.url ?? null,
    coverAlt: h.photos[0]?.alt || h.name,
    startingPrice: h.pricing[0]?.price ?? null,
  }));
}
