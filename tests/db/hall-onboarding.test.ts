/**
 * Phase 2 end-to-end rules against a real database, through the same service
 * functions the server actions call:
 *  - apply -> submit -> review -> approve -> public list
 *  - only the hall's own manager can edit (admin, staff, other managers cannot)
 *  - sensitive-field re-approval after approval
 *  - rejected / suspended halls never public; audit + notifications written
 * Run with: npm run test:db  (needs DATABASE_URL and migrations applied)
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { DEFAULT_SETTINGS } from "@/server/settings/defaults";
import { setStorage, type StorageProvider } from "@/server/storage";
import { getApprovedHalls } from "@/server/halls/queries";
import {
  HallError,
  addHallDocument,
  addHallPhoto,
  createHallDraft,
  decideHall,
  decidePendingChanges,
  moveHallPhoto,
  removeHallDocument,
  saveHallPrices,
  submitHall,
  updateHallContent,
  type Actor,
} from "@/server/halls/service";
import { purgeTestAuditRows } from "./audit-cleanup";

const prisma = new PrismaClient();
const settings = { ...DEFAULT_SETTINGS };

class MemoryStorage implements StorageProvider {
  files = new Map<string, Buffer>();
  async put(key: string, data: Uint8Array) {
    this.files.set(key, Buffer.from(data));
  }
  async get(key: string) {
    const data = this.files.get(key);
    return data ? { data, contentType: "application/octet-stream" } : null;
  }
  async delete(key: string) {
    this.files.delete(key);
  }
}
const storage = new MemoryStorage();

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PDF = new TextEncoder().encode("%PDF-1.4\nfictional test document\n");

let admin: Actor;
let manager: Actor;
let otherManager: Actor;
let staff: Actor;
const created: string[] = [];

async function expectCode(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toSatisfy((e) => e instanceof HallError && e.code === code);
}

const basics = {
  name: "قاعة اختبار المرحلة الثانية",
  type: "MIXED",
  description: "قاعة تجريبية لاختبارات المرحلة الثانية، بيانات وهمية بالكامل.",
};

/** Creates a hall and fills every required step. */
async function completeApplication(name = basics.name) {
  const hall = await createHallDraft(manager, { ...basics, name });
  created.push(hall.id);
  await updateHallContent(
    manager,
    hall.id,
    "location",
    { city: "الرياض", area: "الملقا", lat: "24.8", lng: "46.6" },
    settings,
  );
  await updateHallContent(
    manager,
    hall.id,
    "capacity",
    { capacityMin: "100", capacityMax: "400" },
    settings,
  );
  await updateHallContent(
    manager,
    hall.id,
    "facilities",
    { amenities: ["مواقف سيارات"] },
    settings,
  );
  await saveHallPrices(manager, hall.id, { EVENING_WEEKDAY: "15000", EVENING_WEEKEND: "18000" });
  for (let i = 0; i < settings.minHallPhotos; i++)
    await addHallPhoto(manager, hall.id, JPEG, settings);
  await addHallDocument(
    manager,
    hall.id,
    "COMMERCIAL_REGISTRATION",
    { bytes: PDF, name: "cr.pdf" },
    settings,
  );
  await addHallDocument(manager, hall.id, "LICENCE", { bytes: PDF, name: "licence.pdf" }, settings);
  return hall.id;
}

const statusOf = async (id: string) =>
  (await prisma.hall.findUniqueOrThrow({ where: { id } })).status;
const isPublic = async (id: string) => (await getApprovedHalls(500)).some((h) => h.id === id);

beforeAll(async () => {
  setStorage(storage);
  const suffix = Date.now();
  const mk = async (role: "ADMIN" | "HALL_MANAGER" | "HALL_STAFF", tag: string): Promise<Actor> => {
    const u = await prisma.user.create({
      data: { name: `${tag} test`, email: `p2-${tag}-${suffix}@munasaba.test`, role },
    });
    return { id: u.id, role: u.role, status: u.status };
  };
  admin = await mk("ADMIN", "admin");
  manager = await mk("HALL_MANAGER", "manager");
  otherManager = await mk("HALL_MANAGER", "other");
  staff = await mk("HALL_STAFF", "staff");
});

afterAll(async () => {
  const userIds = [admin, manager, otherManager, staff].map((u) => u.id);
  await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.hall.deleteMany({ where: { id: { in: created } } });
  // Test-only cleanup of this file's own rows (the app never deletes audit rows).
  await purgeTestAuditRows(prisma, { actorId: { in: userIds } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  setStorage(null);
  await prisma.$disconnect();
});

describe("hall application and approval", () => {
  let hallId = "";

  it("creates a draft that is not public", async () => {
    const hall = await createHallDraft(manager, basics);
    created.push(hall.id);
    hallId = hall.id;
    expect(hall.status).toBe("DRAFT");
    expect(hall.managerId).toBe(manager.id);
    expect(await isPublic(hall.id)).toBe(false);
  });

  it("only hall managers can create applications", async () => {
    await expectCode(createHallDraft(admin, basics), "forbidden");
    await expectCode(createHallDraft(staff, basics), "forbidden");
  });

  it("refuses to submit an incomplete application", async () => {
    await expectCode(submitHall(manager, hallId, settings), "incomplete");
  });

  it("validates server-side lists (cities, areas, amenities)", async () => {
    const bad = (input: object, step: "location" | "facilities") =>
      updateHallContent(manager, hallId, step, input, settings);
    await expectCode(
      bad({ city: "مدينة وهمية", area: "x", lat: 1, lng: 1 }, "location"),
      "validation",
    );
    await expectCode(
      bad({ city: "الرياض", area: "حي غير موجود", lat: 1, lng: 1 }, "location"),
      "validation",
    );
    await expectCode(bad({ amenities: ["مسبح أولمبي"] }, "facilities"), "validation");
  });

  it("rejects photos that are not images and caps the count", async () => {
    await expectCode(addHallPhoto(manager, hallId, PDF, settings), "fileType");
    await expectCode(
      addHallPhoto(manager, hallId, JPEG, { ...settings, maxHallPhotos: 0 }),
      "tooManyPhotos",
    );
  });

  it("submits a complete application, notifies admins and audits it", async () => {
    hallId = await completeApplication("قاعة الطلب الكامل");
    await submitHall(manager, hallId, settings);
    expect(await statusOf(hallId)).toBe("UNDER_REVIEW");
    expect(
      await prisma.notification.count({
        where: {
          channel: "IN_APP",
          userId: admin.id,
          type: "HALL_SUBMITTED",
          payload: { equals: { hallId } },
        },
      }),
    ).toBe(1);
    expect(
      await prisma.notification.count({
        where: { channel: "IN_APP", userId: manager.id, type: "HALL_SUBMITTED" },
      }),
    ).toBeGreaterThan(0);
    expect(
      await prisma.auditLog.count({ where: { entityId: hallId, action: "HALL_SUBMITTED" } }),
    ).toBe(1);
  });

  it("locks editing while under review and blocks a double submit", async () => {
    await expectCode(
      updateHallContent(manager, hallId, "capacity", { capacityMin: 1, capacityMax: 2 }, settings),
      "notEditable",
    );
    await expectCode(submitHall(manager, hallId, settings), "invalidTransition");
  });

  it("requires a note to request changes, then lets the manager fix and resubmit", async () => {
    await expectCode(
      decideHall(admin, { hallId, action: "REQUEST_CHANGES", note: "" }),
      "validation",
    );
    await decideHall(admin, { hallId, action: "REQUEST_CHANGES", note: "أضف صورة أوضح للمدخل." });
    const hall = await prisma.hall.findUniqueOrThrow({ where: { id: hallId } });
    expect(hall.status).toBe("NEEDS_CHANGES");
    expect(hall.reviewNote).toBe("أضف صورة أوضح للمدخل.");
    expect(
      await prisma.notification.count({
        where: { channel: "IN_APP", userId: manager.id, type: "HALL_REQUEST_CHANGES" },
      }),
    ).toBe(1);

    await updateHallContent(
      manager,
      hallId,
      "basics",
      { ...basics, name: "قاعة بعد التعديل" },
      settings,
    );
    expect((await prisma.hall.findUniqueOrThrow({ where: { id: hallId } })).name).toBe(
      "قاعة بعد التعديل",
    );
    await submitHall(manager, hallId, settings);
    expect(await statusOf(hallId)).toBe("UNDER_REVIEW");
  });

  it("approves: hall becomes public and documents verified", async () => {
    await expectCode(decideHall(manager, { hallId, action: "APPROVE" }), "forbidden");
    await decideHall(admin, { hallId, action: "APPROVE" });
    const hall = await prisma.hall.findUniqueOrThrow({
      where: { id: hallId },
      include: { documents: true },
    });
    expect(hall.status).toBe("APPROVED");
    expect(hall.approvedAt).not.toBeNull();
    expect(hall.documents.every((d) => d.verifiedById === admin.id)).toBe(true);
    expect(await isPublic(hallId)).toBe(true);
    expect(
      await prisma.notification.count({
        where: { channel: "IN_APP", userId: manager.id, type: "HALL_APPROVE" },
      }),
    ).toBe(1);
  });

  it("refuses invalid admin transitions", async () => {
    await expectCode(decideHall(admin, { hallId, action: "APPROVE" }), "invalidTransition");
    await expectCode(decideHall(admin, { hallId, action: "REACTIVATE" }), "invalidTransition");
  });

  describe("only the hall's manager edits hall data", () => {
    const attempts = (actor: Actor): (() => Promise<unknown>)[] => [
      () => updateHallContent(actor, hallId, "basics", { ...basics, name: "اختطاف" }, settings),
      () =>
        updateHallContent(actor, hallId, "capacity", { capacityMin: 1, capacityMax: 2 }, settings),
      () => saveHallPrices(actor, hallId, { EVENING_WEEKDAY: "1" }),
      () => addHallPhoto(actor, hallId, JPEG, settings),
      () => addHallDocument(actor, hallId, "OTHER", { bytes: PDF, name: "x.pdf" }, settings),
      () => moveHallPhoto(actor, { hallId, photoId: "x", direction: "up" }),
      () => submitHall(actor, hallId, settings),
    ];

    it("admin cannot edit", async () => {
      for (const p of attempts(admin)) await expectCode(p(), "forbidden");
    });
    it("staff cannot edit", async () => {
      for (const p of attempts(staff)) await expectCode(p(), "forbidden");
    });
    it("another manager cannot edit (and cannot even see the hall)", async () => {
      for (const p of attempts(otherManager)) await expectCode(p(), "notFound");
    });
    it("a suspended manager cannot edit their own hall", async () => {
      for (const p of attempts({ ...manager, status: "SUSPENDED" }))
        await expectCode(p(), "forbidden");
    });
    it("nothing changed", async () => {
      const hall = await prisma.hall.findUniqueOrThrow({
        where: { id: hallId },
        include: { pricing: true },
      });
      expect(hall.name).toBe("قاعة بعد التعديل");
      expect(hall.capacityMin).toBe(100);
      expect(hall.pricing.map((p) => p.price).sort()).toEqual([1_500_000, 1_800_000]);
    });
  });

  describe("sensitive-field re-review after approval", () => {
    it("description and prices go live at once", async () => {
      const r = await updateHallContent(
        manager,
        hallId,
        "basics",
        {
          ...basics,
          name: "قاعة بعد التعديل",
          description: "وصف جديد يظهر فورًا للعملاء دون مراجعة الإدارة.",
        },
        settings,
      );
      expect(r.needsReview).toBe(false);
      await saveHallPrices(manager, hallId, { EVENING_WEEKDAY: "16000" });
      const hall = await prisma.hall.findUniqueOrThrow({
        where: { id: hallId },
        include: { pricing: true },
      });
      expect(hall.description).toContain("وصف جديد");
      expect(hall.pricing).toHaveLength(1);
      expect(hall.pendingChanges).toBeNull();
    });

    it("name and capacity wait for the admin; the live hall stays public and unchanged", async () => {
      const r1 = await updateHallContent(
        manager,
        hallId,
        "basics",
        { ...basics, name: "اسم جديد للقاعة" },
        settings,
      );
      const r2 = await updateHallContent(
        manager,
        hallId,
        "capacity",
        { capacityMin: 120, capacityMax: 600 },
        settings,
      );
      expect(r1.needsReview && r2.needsReview).toBe(true);
      const hall = await prisma.hall.findUniqueOrThrow({ where: { id: hallId } });
      expect(hall.name).toBe("قاعة بعد التعديل");
      expect(hall.capacityMax).toBe(400);
      expect(hall.status).toBe("APPROVED");
      expect(hall.pendingChanges).toMatchObject({
        fields: { name: "اسم جديد للقاعة", capacityMin: 120, capacityMax: 600 },
      });
      expect(await isPublic(hallId)).toBe(true);
      expect(
        await prisma.notification.count({
          where: { channel: "IN_APP", userId: admin.id, type: "HALL_CHANGES_SUBMITTED" },
        }),
      ).toBeGreaterThan(0);
    });

    it("admin approves the pending changes", async () => {
      await expectCode(decidePendingChanges(manager, { hallId, approve: true }), "forbidden");
      await decidePendingChanges(admin, { hallId, approve: true });
      const hall = await prisma.hall.findUniqueOrThrow({ where: { id: hallId } });
      expect(hall.name).toBe("اسم جديد للقاعة");
      expect([hall.capacityMin, hall.capacityMax]).toEqual([120, 600]);
      expect(hall.pendingChanges).toBeNull();
      await expectCode(decidePendingChanges(admin, { hallId, approve: true }), "nothingPending");
    });

    it("a new legal document needs re-approval; verified ones cannot be deleted", async () => {
      const verified = await prisma.hallDocument.findFirstOrThrow({
        where: { hallId, kind: "LICENCE" },
      });
      await expectCode(removeHallDocument(manager, hallId, verified.id), "documentLocked");

      const doc = await addHallDocument(
        manager,
        hallId,
        "LICENCE",
        { bytes: PDF, name: "new-licence.pdf" },
        settings,
      );
      expect(doc.verifiedAt).toBeNull();
      const hall = await prisma.hall.findUniqueOrThrow({ where: { id: hallId } });
      expect(hall.pendingChanges).toMatchObject({ documentIds: [doc.id] });

      await expectCode(
        decidePendingChanges(admin, { hallId, approve: false, note: "" }),
        "validation",
      );
      await decidePendingChanges(admin, { hallId, approve: false, note: "الرخصة غير واضحة." });
      expect(await prisma.hallDocument.findUnique({ where: { id: doc.id } })).toBeNull();
      expect(storage.files.has(doc.fileKey)).toBe(false);
      expect(await prisma.hallDocument.findUnique({ where: { id: verified.id } })).not.toBeNull();
    });

    it("an approved replacement document replaces the old one", async () => {
      const old = await prisma.hallDocument.findFirstOrThrow({
        where: { hallId, kind: "LICENCE" },
      });
      const doc = await addHallDocument(
        manager,
        hallId,
        "LICENCE",
        { bytes: PDF, name: "licence-2027.pdf" },
        settings,
      );
      await decidePendingChanges(admin, { hallId, approve: true });
      const docs = await prisma.hallDocument.findMany({ where: { hallId, kind: "LICENCE" } });
      expect(docs.map((d) => d.id)).toEqual([doc.id]);
      expect(docs[0]!.verifiedById).toBe(admin.id);
      expect(storage.files.has(old.fileKey)).toBe(false);
    });
  });

  it("suspended and hidden halls are not public; reactivation restores them", async () => {
    await expectCode(decideHall(admin, { hallId, action: "SUSPEND" }), "validation");
    await decideHall(admin, { hallId, action: "SUSPEND", note: "شكاوى متكررة قيد التحقق." });
    expect(await isPublic(hallId)).toBe(false);
    await decideHall(admin, { hallId, action: "REACTIVATE" });
    expect(await isPublic(hallId)).toBe(true);
    await decideHall(admin, { hallId, action: "HIDE" });
    expect(await isPublic(hallId)).toBe(false);
    await decideHall(admin, { hallId, action: "REACTIVATE" });
    expect(await statusOf(hallId)).toBe("APPROVED");
  });

  it("every admin decision wrote an audit row", async () => {
    const actions = (
      await prisma.auditLog.findMany({
        where: { entityId: hallId, actorId: admin.id },
        orderBy: { createdAt: "asc" },
      })
    ).map((a) => a.action);
    expect(actions).toEqual([
      "HALL_REQUEST_CHANGES",
      "HALL_APPROVE",
      "HALL_CHANGES_APPROVED",
      "HALL_CHANGES_REJECTED",
      "HALL_CHANGES_APPROVED",
      "HALL_SUSPEND",
      "HALL_REACTIVATE",
      "HALL_HIDE",
      "HALL_REACTIVATE",
    ]);
  });
});

describe("rejection", () => {
  it("a rejected hall is never public and can no longer be edited or resubmitted", async () => {
    const id = await completeApplication("قاعة مرفوضة");
    await submitHall(manager, id, settings);
    await expectCode(decideHall(admin, { hallId: id, action: "REJECT", note: "ab" }), "validation");
    await decideHall(admin, { hallId: id, action: "REJECT", note: "الوثائق غير مطابقة." });
    expect(await statusOf(id)).toBe("REJECTED");
    expect(await isPublic(id)).toBe(false);
    await expectCode(
      updateHallContent(manager, id, "capacity", { capacityMin: 1, capacityMax: 2 }, settings),
      "notEditable",
    );
    await expectCode(submitHall(manager, id, settings), "invalidTransition");
    expect(
      await prisma.notification.count({
        where: { channel: "IN_APP", userId: manager.id, type: "HALL_REJECT" },
      }),
    ).toBe(1);
  });
});
