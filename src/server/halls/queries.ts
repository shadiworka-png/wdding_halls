import "server-only";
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
