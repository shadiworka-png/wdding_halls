/**
 * Verifies the SQL guards from the init migration against a real database:
 * one active booking per hall + date + period, FULL_DAY overlapping
 * MORNING / EVENING, and inactive bookings freeing the slot.
 * Run with: npm run test:db  (needs DATABASE_URL and migrations applied)
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PrismaClient, type BookingStatus, type Period } from "@prisma/client";

const prisma = new PrismaClient();
let hallId = "";
let customerId = "";
const date = new Date("2030-06-15T00:00:00Z");
let n = 0;

function book(period: Period, status: BookingStatus = "AWAITING_PAYMENT") {
  n++;
  return prisma.booking.create({
    data: {
      code: `TEST-${Date.now()}-${n}`,
      customerId,
      hallId,
      date,
      period,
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
  const suffix = Date.now();
  const customer = await prisma.user.create({
    data: { name: "Test customer", email: `slot-test-${suffix}@munasaba.test` },
  });
  const manager = await prisma.user.create({
    data: { name: "Test manager", email: `slot-mgr-${suffix}@munasaba.test`, role: "HALL_MANAGER" },
  });
  const hall = await prisma.hall.create({
    data: {
      managerId: manager.id,
      name: "Test hall",
      slug: `slot-test-${suffix}`,
      city: "x",
      area: "y",
      capacityMin: 10,
      capacityMax: 500,
      type: "MIXED",
      description: "",
    },
  });
  customerId = customer.id;
  hallId = hall.id;
});

beforeEach(async () => {
  await prisma.booking.deleteMany({ where: { hallId } });
});

afterAll(async () => {
  await prisma.booking.deleteMany({ where: { hallId } });
  const hall = await prisma.hall.delete({ where: { id: hallId } });
  await prisma.user.deleteMany({ where: { id: { in: [customerId, hall.managerId] } } });
  await prisma.$disconnect();
});

describe("active booking slot constraint", () => {
  it("rejects a second active booking for the same period", async () => {
    await book("EVENING");
    await expect(book("EVENING", "CONFIRMED")).rejects.toThrow();
  });

  it("allows MORNING and EVENING on the same date", async () => {
    await book("MORNING");
    await expect(book("EVENING")).resolves.toBeDefined();
  });

  it("FULL_DAY conflicts with MORNING and with EVENING", async () => {
    await book("MORNING", "CONFIRMED");
    await expect(book("FULL_DAY")).rejects.toThrow();
    await prisma.booking.deleteMany({ where: { hallId } });
    await book("FULL_DAY");
    await expect(book("EVENING")).rejects.toThrow();
    await expect(book("MORNING")).rejects.toThrow();
  });

  it("inactive bookings do not hold the slot", async () => {
    for (const status of ["EXPIRED", "REJECTED", "CANCELLED", "COMPLETED"] as const)
      await book("FULL_DAY", status);
    await expect(book("FULL_DAY")).resolves.toBeDefined();
  });

  it("two simultaneous requests for one slot: exactly one succeeds", async () => {
    const results = await Promise.allSettled([
      book("EVENING"),
      book("EVENING"),
      book("FULL_DAY"),
      book("EVENING"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });
});
