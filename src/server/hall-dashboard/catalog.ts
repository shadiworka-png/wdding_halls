import "server-only";
import { prisma } from "@/lib/prisma";
import { packageSchema, serviceSchema, setActiveSchema } from "@/lib/validation/hall-dashboard";
import { DashboardError, requireHallCapability, type Actor } from "./access";
import { parseOrThrow } from "./parse";

/**
 * H-05: packages and add-on services. Only the hall's own manager edits them.
 * Like prices, they are not sensitive fields: changes go live at once (SPEC
 * §4.1) and never touch existing bookings, which keep their price snapshot.
 * A package or service is switched off rather than deleted, because past
 * bookings point at it.
 */
export async function savePackage(actor: Actor, input: unknown) {
  const data = parseOrThrow(packageSchema, input);
  const { hall } = await requireHallCapability(prisma, actor, data.hallId, "editHall");
  const fields = {
    name: data.name,
    description: data.description,
    price: data.price!,
    maxGuests: data.maxGuests,
    includedItems: data.includedItems,
  };
  if (!data.packageId) return prisma.package.create({ data: { ...fields, hallId: hall.id } });
  const { count } = await prisma.package.updateMany({
    where: { id: data.packageId, hallId: hall.id },
    data: fields,
  });
  if (count === 0) throw new DashboardError("notFound");
}

export async function saveService(actor: Actor, input: unknown) {
  const data = parseOrThrow(serviceSchema, input);
  const { hall } = await requireHallCapability(prisma, actor, data.hallId, "editHall");
  const fields = { name: data.name, priceType: data.priceType, price: data.price! };
  if (!data.serviceId) return prisma.service.create({ data: { ...fields, hallId: hall.id } });
  const { count } = await prisma.service.updateMany({
    where: { id: data.serviceId, hallId: hall.id },
    data: fields,
  });
  if (count === 0) throw new DashboardError("notFound");
}

export async function setCatalogItemActive(actor: Actor, input: unknown) {
  const data = parseOrThrow(setActiveSchema, input);
  const { hall } = await requireHallCapability(prisma, actor, data.hallId, "editHall");
  const where = { id: data.id, hallId: hall.id };
  const { count } =
    data.kind === "package"
      ? await prisma.package.updateMany({ where, data: { active: data.active } })
      : await prisma.service.updateMany({ where, data: { active: data.active } });
  if (count === 0) throw new DashboardError("notFound");
}

export async function getHallCatalog(actor: Actor, hallId: string) {
  const { hall } = await requireHallCapability(prisma, actor, hallId, "editHall");
  const [packages, services] = await Promise.all([
    prisma.package.findMany({
      where: { hallId: hall.id },
      orderBy: [{ active: "desc" }, { price: "asc" }],
      include: { _count: { select: { bookings: true } } },
    }),
    prisma.service.findMany({
      where: { hallId: hall.id },
      orderBy: [{ active: "desc" }, { name: "asc" }],
    }),
  ]);
  return { hall, packages, services };
}
