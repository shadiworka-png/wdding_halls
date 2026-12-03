import type { MetadataRoute } from "next";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/** sitemap.xml (SPEC §8 SEO): the public pages and every approved hall. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  const halls = await prisma.hall.findMany({
    where: { status: "APPROVED" },
    select: { slug: true, updatedAt: true },
    orderBy: { updatedAt: "desc" },
    take: 45_000,
  });
  const fixed = ["", "/halls", "/faq", "/terms", "/privacy"].map((path) => ({
    url: `${base}${path}`,
    changeFrequency: "weekly" as const,
    priority: path === "" ? 1 : 0.6,
  }));
  return [
    ...fixed,
    ...halls.map((h) => ({
      url: `${base}/halls/${encodeURIComponent(h.slug)}`,
      lastModified: h.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
  ];
}
