import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { SETTINGS_SECTIONS, type SettingsSection } from "@/lib/validation/admin";
import { writeAudit } from "@/server/audit";
import { getSettings } from "@/server/settings";
import type { Settings } from "@/server/settings/defaults";
import { AdminError, assertAdmin, parseOrThrow, type AdminActor } from "./errors";

/**
 * A-06 / A-09: the admin edits platform settings one section at a time.
 * Values are validated with Zod, written to the Setting table and audited
 * with before/after. Changes apply to new bookings only: every booking keeps
 * the deposit %, commission %, currency and deadlines it was created with.
 */
const SECTION_KEYS: Record<SettingsSection, (keyof Settings)[]> = {
  money: ["depositPercent", "commissionPercent", "payoutTiming", "currency"],
  bookingRules: [
    "paymentTimeoutHours",
    "confirmTimeoutHours",
    "maxUnpaidHoldsPerCustomer",
    "calendarMonthsAhead",
  ],
  cancellation: ["cancellationTiers", "hallOrPlatformCancellationRefundPercent"],
  calendar: ["weekendDays", "seasons"],
  bank: ["bankTransfer"],
  places: ["cities", "amenities"],
  content: ["siteContent"],
  notifications: ["notificationReminders"],
  engagement: [
    "reviewWindowDays",
    "reviewMaxPhotos",
    "rescheduleMinDaysBefore",
    "rescheduleMaxPerBooking",
    "rescheduleResponseHours",
    "chatDaysAfterEvent",
    "chatMaxMessagesPerHour",
  ],
};

/** The section's new values as Setting rows (key -> value). */
function toRows(section: SettingsSection, data: Record<string, unknown>): Partial<Settings> {
  if (section === "bank") return { bankTransfer: data as Settings["bankTransfer"] };
  if (section === "content") return { siteContent: data as Settings["siteContent"] };
  if (section === "notifications")
    return { notificationReminders: data as Settings["notificationReminders"] };
  return data as Partial<Settings>;
}

export async function updateSettingsSection(
  actor: AdminActor,
  section: unknown,
  input: unknown,
): Promise<void> {
  assertAdmin(actor);
  if (typeof section !== "string" || !(section in SETTINGS_SECTIONS))
    throw new AdminError("validation");
  const key = section as SettingsSection;
  const data = parseOrThrow(SETTINGS_SECTIONS[key], input) as Record<string, unknown>;
  const values = toRows(key, data);

  if (key === "places") await assertPlacesStillCover(values.cities!);

  const current = await getSettingsFresh();
  const before = Object.fromEntries(SECTION_KEYS[key].map((k) => [k, current[k]]));
  await prisma.$transaction(async (tx) => {
    for (const [k, value] of Object.entries(values)) {
      const json = value as Prisma.InputJsonValue;
      await tx.setting.upsert({
        where: { key: k },
        update: { value: json },
        create: { key: k, value: json },
      });
    }
    await writeAudit(tx, {
      actorId: actor.id,
      action: "SETTINGS_UPDATED",
      entityType: "Setting",
      entityId: key,
      before: before as Prisma.InputJsonValue,
      after: values as Prisma.InputJsonValue,
    });
  });
}

/** Settings read past the per-request cache (the page re-renders after a save). */
async function getSettingsFresh(): Promise<Settings> {
  return getSettings();
}

/**
 * A city or area that a hall uses cannot be removed from the list: search
 * filters and hall forms would lose it. (Rename = add the new one, move the
 * halls, then remove the old one.)
 */
async function assertPlacesStillCover(cities: Settings["cities"]) {
  const used = await prisma.hall.findMany({
    distinct: ["city", "area"],
    select: { city: true, area: true },
  });
  const missing = used.filter(
    (h) => !cities.some((c) => c.name === h.city && c.areas.includes(h.area)),
  );
  if (missing.length > 0)
    throw new AdminError(
      "placeInUse",
      { cities: "placeInUse" },
      missing.map((m) => `${m.city}: ${m.area}`).join("، "),
    );
}
