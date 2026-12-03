/**
 * Phase 9 hardening against a real database:
 *  - the audit log is append-only in the database itself (trigger);
 *  - rate limits count atomically across concurrent calls and reset per window;
 *  - personal data export and account closing (privacy).
 * Run with: npm run test:db
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { hitNamedLimit, hitRateLimit } from "@/server/security/rate-limit";
import {
  DELETED_USER_NAME,
  DELETE_CONFIRM_PHRASE,
  PrivacyError,
  deleteMyAccount,
  exportMyData,
  type PrivacyActor,
} from "@/server/privacy/service";
import { purgeTestAuditRows } from "./audit-cleanup";

const prisma = new PrismaClient();
const suffix = String(Date.now()).slice(-7);
const userIds: string[] = [];
let hallId = "";
let customer: PrivacyActor;
let busyCustomer: PrivacyActor;
let manager: PrivacyActor;

async function mkUser(role: "CUSTOMER" | "HALL_MANAGER", i: number) {
  const u = await prisma.user.create({
    data: {
      name: `خصوصية ${i}`,
      email: `privacy-${i}-${suffix}@munasaba.test`,
      phone: `+96657${suffix}${i}`,
      passwordHash: "x",
      role,
      notificationPrefs: { email: true, sms: false },
    },
  });
  userIds.push(u.id);
  return { id: u.id, role: u.role, status: u.status };
}

async function mkBooking(customerId: string, status: "COMPLETED" | "CONFIRMED", day: number) {
  return prisma.booking.create({
    data: {
      code: `PRV-${suffix}-${day}`,
      customerId,
      hallId,
      date: new Date(Date.UTC(2030, 0, day)),
      period: "EVENING",
      guests: 100,
      hallPrice: 1_000_000,
      total: 1_000_000,
      depositPercent: 25,
      commissionPercent: 10,
      depositAmount: 250_000,
      balanceAmount: 750_000,
      currency: "SAR",
      status,
    },
  });
}

beforeAll(async () => {
  customer = await mkUser("CUSTOMER", 1);
  busyCustomer = await mkUser("CUSTOMER", 2);
  manager = await mkUser("HALL_MANAGER", 3);
  const hall = await prisma.hall.create({
    data: {
      managerId: manager.id,
      name: "قاعة اختبار الخصوصية",
      slug: `privacy-test-${suffix}`,
      city: "الرياض",
      area: "الملقا",
      capacityMin: 50,
      capacityMax: 300,
      type: "MIXED",
      description: "قاعة وهمية.",
      status: "APPROVED",
    },
  });
  hallId = hall.id;
  const done = await mkBooking(customer.id, "COMPLETED", 1);
  await prisma.transaction.create({
    data: {
      bookingId: done.id,
      hallId,
      type: "DEPOSIT",
      amount: 250_000,
      currency: "SAR",
      method: "GATEWAY",
      status: "SUCCEEDED",
    },
  });
  await mkBooking(busyCustomer.id, "CONFIRMED", 2);
  await prisma.favourite.create({ data: { userId: customer.id, hallId } });
  await prisma.notification.create({
    data: { userId: customer.id, type: "TEST", channel: "IN_APP", title: "t", body: "b" },
  });
});

afterAll(async () => {
  await purgeTestAuditRows(prisma, {
    OR: [
      { actorId: { in: userIds } },
      { entityId: { in: userIds } },
      { action: "AUDIT_TRIGGER_TEST" },
    ],
  });
  const bookings = await prisma.booking.findMany({ where: { hallId }, select: { id: true } });
  await prisma.transaction.deleteMany({ where: { bookingId: { in: bookings.map((b) => b.id) } } });
  await prisma.booking.deleteMany({ where: { hallId } });
  await prisma.favourite.deleteMany({ where: { hallId } });
  await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.hall.deleteMany({ where: { id: hallId } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.rateLimit.deleteMany({ where: { key: { startsWith: `test:${suffix}` } } });
  await prisma.$disconnect();
});

describe("AuditLog is append-only in the database", () => {
  it("rejects UPDATE, DELETE and TRUNCATE, and still accepts INSERT", async () => {
    const row = await prisma.auditLog.create({
      data: { action: "AUDIT_TRIGGER_TEST", entityType: "Test", entityId: suffix },
    });
    await expect(
      prisma.auditLog.update({ where: { id: row.id }, data: { action: "TAMPERED" } }),
    ).rejects.toThrow(/append-only/);
    await expect(prisma.auditLog.delete({ where: { id: row.id } })).rejects.toThrow(/append-only/);
    await expect(prisma.$executeRawUnsafe(`TRUNCATE "AuditLog"`)).rejects.toThrow(/append-only/);
    const still = await prisma.auditLog.findUniqueOrThrow({ where: { id: row.id } });
    expect(still.action).toBe("AUDIT_TRIGGER_TEST");
  });
});

describe("rate limits", () => {
  it("counts concurrent hits exactly and blocks past the limit", async () => {
    const key = `test:${suffix}:burst`;
    const rule = { limit: 5, windowSeconds: 60 };
    const results = await Promise.all(Array.from({ length: 12 }, () => hitRateLimit(key, rule)));
    expect(results.filter((r) => r.ok)).toHaveLength(5);
    expect(results.map((r) => r.count).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 12 }, (_, i) => i + 1),
    );
    const blocked = results.find((r) => !r.ok)!;
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
    expect(blocked.retryAfterSeconds).toBeLessThanOrEqual(60);
  });

  it("starts a new window once the old one has passed", async () => {
    const key = `test:${suffix}:window`;
    const rule = { limit: 1, windowSeconds: 60 };
    expect((await hitRateLimit(key, rule)).ok).toBe(true);
    expect((await hitRateLimit(key, rule)).ok).toBe(false);
    await prisma.rateLimit.update({
      where: { key },
      data: { windowStart: new Date(Date.now() - 61_000) },
    });
    const fresh = await hitRateLimit(key, rule);
    expect(fresh).toMatchObject({ ok: true, count: 1 });
  });

  it("never limits an unknown IP (one shared bucket would let one abuser lock everyone out)", async () => {
    for (let i = 0; i < 60; i++)
      expect((await hitNamedLimit("signInPerIp", "unknown")).ok).toBe(true);
    expect(await prisma.rateLimit.count({ where: { key: "signInPerIp:unknown" } })).toBe(0);
  });

  it("named limits block past their rule", async () => {
    const subject = `test:${suffix}:named`;
    const results = [];
    for (let i = 0; i < 11; i++) results.push(await hitNamedLimit("signInPerIdentifier", subject));
    expect(results.filter((r) => r.ok)).toHaveLength(10);
    await prisma.rateLimit.deleteMany({ where: { key: `signInPerIdentifier:${subject}` } });
  });

  it("keeps separate subjects apart", async () => {
    const rule = { limit: 1, windowSeconds: 60 };
    expect((await hitRateLimit(`test:${suffix}:a`, rule)).ok).toBe(true);
    expect((await hitRateLimit(`test:${suffix}:b`, rule)).ok).toBe(true);
  });
});

describe("personal data export", () => {
  it("returns the user's own profile, bookings with payments, favourites and notifications", async () => {
    const data = await exportMyData(customer);
    expect(data.user.id).toBe(customer.id);
    expect(data.user).not.toHaveProperty("passwordHash");
    expect(data.bookings).toHaveLength(1);
    expect(data.bookings[0]!.transactions[0]).toMatchObject({ type: "DEPOSIT", amount: 250_000 });
    expect(data.favourites).toHaveLength(1);
    expect(data.notifications).toHaveLength(1);
    // Nothing of another customer's.
    expect(JSON.stringify(data)).not.toContain(busyCustomer.id);
  });

  it("refuses a suspended or closed account", async () => {
    await expect(exportMyData({ ...customer, status: "SUSPENDED" })).rejects.toThrow(PrivacyError);
  });
});

describe("closing an account", () => {
  it("is for customers only; hall accounts go through support", async () => {
    await expect(deleteMyAccount(manager, DELETE_CONFIRM_PHRASE)).rejects.toMatchObject({
      code: "accountDeletionRole",
    });
  });

  it("needs the exact confirmation phrase", async () => {
    await expect(deleteMyAccount(customer, "delete")).rejects.toMatchObject({
      code: "confirmPhraseMismatch",
    });
  });

  it("is refused while a booking is still running", async () => {
    await expect(deleteMyAccount(busyCustomer, DELETE_CONFIRM_PHRASE)).rejects.toMatchObject({
      code: "accountHasActiveBookings",
    });
    const u = await prisma.user.findUniqueOrThrow({ where: { id: busyCustomer.id } });
    expect(u.status).toBe("ACTIVE");
  });

  it("removes personal data but keeps the booking and money trail, and audits it", async () => {
    await deleteMyAccount(customer, ` ${DELETE_CONFIRM_PHRASE} `);
    const u = await prisma.user.findUniqueOrThrow({ where: { id: customer.id } });
    expect(u).toMatchObject({
      name: DELETED_USER_NAME,
      email: null,
      phone: null,
      passwordHash: null,
      phoneVerifiedAt: null,
      status: "DELETED",
      notificationPrefs: {},
    });
    expect(u.deletedAt).toBeInstanceOf(Date);
    expect(await prisma.favourite.count({ where: { userId: customer.id } })).toBe(0);
    expect(await prisma.notification.count({ where: { userId: customer.id } })).toBe(0);
    expect(await prisma.booking.count({ where: { customerId: customer.id } })).toBe(1);
    expect(
      await prisma.transaction.count({ where: { booking: { customerId: customer.id } } }),
    ).toBe(1);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { entityId: customer.id, action: "ACCOUNT_DELETED" },
    });
    expect(audit.before).toBeNull();
    expect(audit.after).toBeNull();
  });

  it("cannot be done twice", async () => {
    await expect(
      deleteMyAccount({ ...customer, status: "DELETED" }, DELETE_CONFIRM_PHRASE),
    ).rejects.toMatchObject({ code: "forbidden" });
  });
});
