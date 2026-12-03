import "server-only";
import { prisma } from "@/lib/prisma";
import { PUBLIC_REVIEW_STATUSES, summarizeRatings } from "@/lib/reviews/rules";

/** C-11: everything the comparison table shows, for APPROVED halls only, in the asked order. */
export async function getCompareHalls(slugs: string[]) {
  if (slugs.length === 0) return [];
  const halls = await prisma.hall.findMany({
    where: { slug: { in: slugs }, status: "APPROVED" },
    select: {
      id: true,
      slug: true,
      name: true,
      city: true,
      area: true,
      type: true,
      capacityMin: true,
      capacityMax: true,
      amenities: true,
      ratingAvg: true,
      ratingCount: true,
      photos: {
        where: { status: "VISIBLE" },
        orderBy: { order: "asc" },
        take: 1,
        select: { url: true, alt: true },
      },
      pricing: { select: { period: true, dayType: true, price: true } },
      packages: { where: { active: true }, orderBy: { price: "asc" }, select: { name: true } },
      services: { where: { active: true }, orderBy: { name: "asc" }, select: { name: true } },
      reviews: {
        where: { status: { in: [...PUBLIC_REVIEW_STATUSES] } },
        select: { rating: true, subRatings: true },
      },
    },
  });
  return slugs
    .map((s) => halls.find((h) => h.slug === s))
    .filter((h): h is (typeof halls)[number] => !!h)
    .map(({ reviews, ...h }) => ({ ...h, summary: summarizeRatings(reviews) }));
}
