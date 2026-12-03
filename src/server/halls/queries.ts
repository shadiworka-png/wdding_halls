import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

/** Public hall card data. Only APPROVED halls are ever returned. */
export type HallCardData = {
  id: string;
  slug: string;
  name: string;
  city: string;
  area: string;
  type: "MEN" | "WOMEN" | "MIXED" | "OUTDOOR";
  capacityMin: number;
  capacityMax: number;
  ratingAvg: number;
  ratingCount: number;
  coverUrl: string | null;
  coverAlt: string;
  startingPrice: number | null;
};

async function listApproved(where: { featured?: boolean }, take: number): Promise<HallCardData[]> {
  const halls = await prisma.hall.findMany({
    where: { status: "APPROVED", ...where },
    orderBy: [{ ratingAvg: "desc" }, { createdAt: "desc" }],
    take,
    include: {
      photos: { where: { status: "VISIBLE" }, orderBy: { order: "asc" }, take: 1 },
      pricing: { orderBy: { price: "asc" }, take: 1 },
    },
  });
  return halls.map((h) => ({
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

export function getFeaturedHalls(take = 6) {
  return listApproved({ featured: true }, take);
}

export function getApprovedHalls(take = 48) {
  return listApproved({}, take);
}

/**
 * Everything the public hall page shows. Only APPROVED halls: any other
 * status (draft, under review, suspended, hidden, rejected) is "not found".
 * Pending sensitive edits are not applied: the public sees the approved values.
 */
export async function getPublicHall(slug: string) {
  return prisma.hall.findFirst({
    where: { slug, status: "APPROVED" },
    select: {
      id: true,
      slug: true,
      name: true,
      city: true,
      area: true,
      lat: true,
      lng: true,
      type: true,
      capacityMin: true,
      capacityMax: true,
      description: true,
      policies: true,
      amenities: true,
      ratingAvg: true,
      ratingCount: true,
      photos: {
        where: { status: "VISIBLE" },
        orderBy: [{ order: "asc" }, { createdAt: "asc" }],
        select: { id: true, url: true, alt: true },
      },
      pricing: { select: { period: true, dayType: true, price: true } },
      packages: {
        where: { active: true },
        orderBy: { price: "asc" },
        select: {
          id: true,
          name: true,
          description: true,
          price: true,
          maxGuests: true,
          includedItems: true,
        },
      },
      services: {
        where: { active: true },
        orderBy: { name: "asc" },
        select: { id: true, name: true, priceType: true, price: true },
      },
      reviews: {
        where: { status: "VISIBLE" },
        orderBy: { createdAt: "desc" },
        take: 10,
        select: {
          id: true,
          rating: true,
          comment: true,
          hallReply: true,
          createdAt: true,
          customer: { select: { name: true } },
        },
      },
    },
  });
}

export type PublicHall = NonNullable<Awaited<ReturnType<typeof getPublicHall>>>;

// ─── Hall manager ────────────────────────────────────────────────────────

const hallDetailInclude = {
  photos: { orderBy: [{ order: "asc" as const }, { createdAt: "asc" as const }] },
  pricing: true,
  documents: { orderBy: { createdAt: "asc" as const } },
};

/** A hall with everything the manager edits, or null if it is not this manager's hall. */
export async function getHallForManager(managerId: string, hallId: string) {
  const hall = await prisma.hall.findUnique({ where: { id: hallId }, include: hallDetailInclude });
  return hall && hall.managerId === managerId ? hall : null;
}

export type ManagerHall = NonNullable<Awaited<ReturnType<typeof getHallForManager>>>;

// ─── Site admin ──────────────────────────────────────────────────────────

export const ADMIN_HALL_FILTERS = [
  "UNDER_REVIEW",
  "PENDING_CHANGES",
  "NEEDS_CHANGES",
  "APPROVED",
  "SUSPENDED",
  "HIDDEN",
  "REJECTED",
  "DRAFT",
  "ALL",
] as const;
export type AdminHallFilter = (typeof ADMIN_HALL_FILTERS)[number];

function adminWhere(filter: AdminHallFilter): Prisma.HallWhereInput {
  if (filter === "ALL") return {};
  if (filter === "PENDING_CHANGES") return { pendingChanges: { not: Prisma.DbNull } };
  return { status: filter };
}

export function listHallsForAdmin(filter: AdminHallFilter) {
  return prisma.hall.findMany({
    where: adminWhere(filter),
    orderBy:
      filter === "UNDER_REVIEW"
        ? [{ submittedAt: "asc" }, { createdAt: "asc" }]
        : [{ updatedAt: "desc" }],
    take: 200,
    select: {
      id: true,
      name: true,
      city: true,
      area: true,
      status: true,
      submittedAt: true,
      updatedAt: true,
      pendingChanges: true,
      manager: { select: { name: true } },
    },
  });
}

export async function adminHallCounts() {
  const [byStatus, pendingChanges] = await Promise.all([
    prisma.hall.groupBy({ by: ["status"], _count: { _all: true } }),
    prisma.hall.count({ where: { pendingChanges: { not: Prisma.DbNull } } }),
  ]);
  const counts = Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])) as Partial<
    Record<string, number>
  >;
  return { ...counts, PENDING_CHANGES: pendingChanges } as Partial<Record<AdminHallFilter, number>>;
}

export async function getHallForAdmin(hallId: string) {
  const [hall, audit] = await Promise.all([
    prisma.hall.findUnique({
      where: { id: hallId },
      include: {
        ...hallDetailInclude,
        manager: { select: { id: true, name: true, email: true, phone: true, status: true } },
      },
    }),
    prisma.auditLog.findMany({
      where: { entityType: "Hall", entityId: hallId },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: { actor: { select: { name: true, role: true } } },
    }),
  ]);
  return hall ? { hall, audit } : null;
}
