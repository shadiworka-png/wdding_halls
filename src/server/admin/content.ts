import "server-only";
import { prisma } from "@/lib/prisma";
import { featuredSchema } from "@/lib/validation/admin";
import { writeAudit } from "@/server/audit";
import { AdminError, assertAdmin, parseOrThrow, type AdminActor } from "./errors";

/**
 * A-09: featured halls on the home page. Featuring is a listing decision,
 * not hall content, so it stays with the admin (who still never edits a
 * hall's own data). Only approved halls can be featured.
 */
export async function setHallFeatured(actor: AdminActor, input: unknown) {
  assertAdmin(actor);
  const { hallId, featured } = parseOrThrow(featuredSchema, input);
  return prisma.$transaction(async (tx) => {
    const hall = await tx.hall.findUnique({
      where: { id: hallId },
      select: { id: true, status: true, featured: true },
    });
    if (!hall) throw new AdminError("notFound");
    if (featured && hall.status !== "APPROVED") throw new AdminError("actionNotAllowed");
    if (hall.featured === featured) return;
    await tx.hall.update({ where: { id: hall.id }, data: { featured } });
    await writeAudit(tx, {
      actorId: actor.id,
      action: featured ? "HALL_FEATURED" : "HALL_UNFEATURED",
      entityType: "Hall",
      entityId: hall.id,
      before: { featured: hall.featured },
      after: { featured },
    });
  });
}

export function listFeaturableHalls() {
  return prisma.hall.findMany({
    where: { status: "APPROVED" },
    orderBy: [{ featured: "desc" }, { name: "asc" }],
    select: { id: true, name: true, city: true, area: true, featured: true, ratingAvg: true },
  });
}
