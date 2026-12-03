/**
 * Phase 4 booking rules against a real database, through the same service
 * functions the server actions, webhook and cron job call:
 *  - request -> pay deposit -> hall confirms / rejects;
 *  - timeouts (24h payment, 48h confirmation), late payments refunded;
 *  - one active booking per slot, also under concurrency; CLOSED slots refused;
 *  - cancellation tiers and who may cancel; every money movement a Transaction;
 *  - customer phone hidden from the hall until confirmation.
 * Run with: npm run test:db  (needs DATABASE_URL and migrations applied)
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { DEFAULT_SETTINGS } from "@/server/settings/defaults";
import { addDays, parseIsoDate, todayIn } from "@/lib/dates";
import {
  BookingError,
  cancelBooking,
  completeDepositPayment,
  confirmBooking,
  createBooking,
  rejectBooking,
  runBookingTimeouts,
  startDepositPayment,
  type Actor,
} from "@/server/bookings/service";
import { getHallBookings } from "@/server/bookings/queries";
import { MockPaymentProvider, setPaymentProviderForTests } from "@/server/providers/payment";
import { purgeTestAuditRows } from "./audit-cleanup";

const prisma = new PrismaClient();
const settings = { ...DEFAULT_SETTINGS };
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const today = todayIn(settings.timezone);

let customers: Actor[] = [];
let manager: Actor;
let otherManager: Actor;
let hallId = "";
let packageId = "";
let serviceIds: string[] = [];
const userIds: string[] = [];
let dayOffset = 60;

/** A fresh event date for each scenario, `days` ahead (default: unique, ≥60 days). */
function nextDate(days?: number) {
  return addDays(today, days ?? dayOffset++);
}

async function expectCode(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toSatisfy((e) => e instanceof BookingError && e.code === code);
}

function request(customer: Actor, date: string, extra: Record<string, unknown> = {}) {
  return createBooking(
    customer,
    { hallId, date, period: "EVENING", guests: 80, ...extra },
    settings,
  );
}

/** Request + pay: returns the booking in AWAITING_HALL_CONFIRMATION. */
async function paidBooking(customer: Actor, date: string, now = new Date()) {
  const b = await request(customer, date);
  const { paymentId } = await startDepositPayment(customer, b.id, settings, now);
  await completeDepositPayment(paymentId, "SUCCEEDED", settings, now);
  return prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
}

beforeAll(async () => {
  const suffix = Date.now();
  const mk = async (role: "CUSTOMER" | "HALL_MANAGER", i: number) => {
    const u = await prisma.user.create({
      data: {
        name: `Booking test ${role} ${i}`,
        email: `booking-${role.toLowerCase()}-${i}-${suffix}@munasaba.test`,
        phone: role === "CUSTOMER" ? `+9665${String(suffix).slice(-7)}${i}`.slice(0, 13) : null,
        role,
      },
    });
    userIds.push(u.id);
    return { id: u.id, role: u.role, status: u.status } satisfies Actor;
  };
  customers = [];
  for (let i = 0; i < 6; i++) customers.push(await mk("CUSTOMER", i));
  manager = await mk("HALL_MANAGER", 0);
  otherManager = await mk("HALL_MANAGER", 1);

  const hall = await prisma.hall.create({
    data: {
      managerId: manager.id,
      name: "قاعة اختبار الحجز",
      slug: `booking-test-${suffix}`,
      city: "الرياض",
      area: "الملقا",
      capacityMin: 50,
      capacityMax: 300,
      type: "MIXED",
      description: "قاعة وهمية لاختبارات الحجز.",
      status: "APPROVED",
      pricing: {
        create: [
          { period: "MORNING", dayType: "WEEKDAY", price: 1_000_000 },
          { period: "EVENING", dayType: "WEEKDAY", price: 2_000_000 },
          { period: "FULL_DAY", dayType: "WEEKDAY", price: 2_800_000 },
        ],
      },
      packages: { create: [{ name: "فضية", price: 500_000, maxGuests: 100 }] },
      services: {
        create: [
          { name: "ضيافة", priceType: "PER_GUEST", price: 5_000 },
          { name: "تصوير", priceType: "FLAT", price: 150_000 },
        ],
      },
    },
    include: { packages: true, services: { orderBy: { name: "asc" } } },
  });
  hallId = hall.id;
  packageId = hall.packages[0]!.id;
  serviceIds = hall.services.map((s) => s.id);
});

afterAll(async () => {
  const bookings = await prisma.booking.findMany({ where: { hallId }, select: { id: true } });
  const ids = bookings.map((b) => b.id);
  await purgeTestAuditRows(prisma, { entityId: { in: ids } });
  await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.transaction.deleteMany({ where: { bookingId: { in: ids } } });
  await prisma.calendarSlot.deleteMany({ where: { hallId } });
  await prisma.booking.deleteMany({ where: { hallId } });
  await prisma.hall.delete({ where: { id: hallId } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

describe("booking request", () => {
  it("prices on the server, holds the slot as PENDING for the payment timeout", async () => {
    const date = nextDate();
    const before = Date.now();
    const b = await request(customers[0]!, date, {
      guests: 90,
      packageId,
      serviceIds,
    });
    // hall 20,000 + package 5,000 + catering 50 × 90 + photo 1,500 (in halalas)
    expect(b.status).toBe("AWAITING_PAYMENT");
    expect(b.hallPrice).toBe(2_000_000);
    expect(b.packagePrice).toBe(500_000);
    expect(b.servicesTotal).toBe(450_000 + 150_000);
    expect(b.total).toBe(3_100_000);
    expect(b.depositAmount).toBe(775_000);
    expect(b.balanceAmount).toBe(2_325_000);
    expect(b.code).toMatch(/^MN-[A-Z2-9]{6}$/);
    expect(b.expiresAt!.getTime() - before).toBeGreaterThanOrEqual(24 * HOUR - 1000);
    expect(b.expiresAt!.getTime() - before).toBeLessThanOrEqual(24 * HOUR + 5000);

    const slot = await prisma.calendarSlot.findFirst({ where: { bookingId: b.id } });
    expect(slot?.state).toBe("PENDING");
    const lines = await prisma.bookingService.findMany({ where: { bookingId: b.id } });
    expect(lines).toHaveLength(2);
    const notes = await prisma.notification.findMany({
      where: {
        channel: "IN_APP",
        userId: { in: [customers[0]!.id, manager.id] },
        payload: { path: ["bookingId"], equals: b.id },
      },
    });
    expect(notes.map((n) => n.type).sort()).toEqual(["BOOKING_CREATED", "BOOKING_REQUESTED"]);
    await cancelBooking(customers[0]!, b.id, settings);
  });

  it("refuses a taken slot, and FULL_DAY against an evening booking", async () => {
    const date = nextDate();
    const first = await request(customers[0]!, date);
    await expectCode(request(customers[1]!, date), "slotUnavailable");
    await expectCode(request(customers[1]!, date, { period: "FULL_DAY" }), "slotUnavailable");
    const morning = await request(customers[1]!, date, { period: "MORNING" });
    expect(morning.status).toBe("AWAITING_PAYMENT");
    await cancelBooking(customers[0]!, first.id, settings);
    await cancelBooking(customers[1]!, morning.id, settings);
  });

  it("two customers at the same moment: exactly one gets the slot", async () => {
    const date = nextDate();
    const results = await Promise.allSettled(customers.slice(0, 5).map((c) => request(c, date)));
    const ok = results.filter((r) => r.status === "fulfilled");
    expect(ok).toHaveLength(1);
    for (const r of results)
      if (r.status === "rejected")
        expect(r.reason instanceof BookingError && r.reason.code).toBe("slotUnavailable");
    const winner = (ok[0] as PromiseFulfilledResult<{ id: string; customerId: string }>).value;
    await cancelBooking(
      customers.find((c) => c.id === winner.customerId)!,
      winner.id,
      settings,
    );
  });

  it("refuses a slot the hall closed", async () => {
    const date = nextDate();
    await prisma.calendarSlot.create({
      data: {
        hallId,
        date: parseIsoDate(date)!,
        period: "FULL_DAY",
        state: "CLOSED",
        reason: "صيانة",
      },
    });
    await expectCode(request(customers[0]!, date), "slotUnavailable");
    await expectCode(request(customers[0]!, date, { period: "MORNING" }), "slotUnavailable");
  });

  it("validates the request against the hall", async () => {
    const c = customers[0]!;
    await expectCode(request(c, addDays(today, -1)), "dateOutOfRange");
    await expectCode(request(c, addDays(today, 365 * 3)), "dateOutOfRange");
    await expectCode(request(c, nextDate(), { guests: 301 }), "tooManyGuests");
    await expectCode(request(c, nextDate(), { guests: 150, packageId }), "packageTooSmall");
    await expectCode(
      request(c, nextDate(), { serviceIds: ["not-a-service"] }),
      "serviceUnavailable",
    );
    await expectCode(request(c, nextDate(), { period: "NIGHT" }), "validation");
    await expectCode(
      createBooking(manager, { hallId, date: nextDate(), period: "EVENING", guests: 10 }, settings),
      "forbidden",
    );
  });

  it("limits unpaid holds per customer", async () => {
    const c = customers[5]!;
    const holds = [];
    for (let i = 0; i < settings.maxUnpaidHoldsPerCustomer; i++)
      holds.push(await request(c, nextDate()));
    await expectCode(request(c, nextDate()), "tooManyHolds");
    for (const h of holds) await cancelBooking(c, h.id, settings);
  });
});

describe("deposit payment", () => {
  it("pays the platform, moves to AWAITING_HALL_CONFIRMATION with a 48h deadline; idempotent", async () => {
    const c = customers[0]!;
    const b = await request(c, nextDate());
    const now = new Date();
    const { paymentId, checkoutUrl } = await startDepositPayment(c, b.id, settings, now);
    expect(checkoutUrl).toContain(paymentId);
    const pending = await prisma.transaction.findFirstOrThrow({ where: { gatewayRef: paymentId } });
    expect(pending).toMatchObject({ type: "DEPOSIT", status: "PENDING", amount: b.depositAmount });

    expect((await completeDepositPayment(paymentId, "SUCCEEDED", settings, now)).outcome).toBe(
      "paid",
    );
    expect((await completeDepositPayment(paymentId, "SUCCEEDED", settings, now)).outcome).toBe(
      "alreadyProcessed",
    );
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(after.status).toBe("AWAITING_HALL_CONFIRMATION");
    expect(after.confirmDeadline!.getTime() - now.getTime()).toBe(48 * HOUR);
    const deposits = await prisma.transaction.findMany({
      where: { bookingId: b.id, type: "DEPOSIT" },
    });
    expect(deposits.map((d) => d.status)).toEqual(["SUCCEEDED"]);
    expect(
      await prisma.auditLog.count({ where: { entityId: b.id, action: "DEPOSIT_RECEIVED" } }),
    ).toBe(1);
    await cancelBooking(c, b.id, settings);
  });

  it("a failed payment changes nothing but the transaction", async () => {
    const c = customers[1]!;
    const b = await request(c, nextDate());
    const { paymentId } = await startDepositPayment(c, b.id, settings);
    expect((await completeDepositPayment(paymentId, "FAILED", settings)).outcome).toBe("failed");
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe(
      "AWAITING_PAYMENT",
    );
    expect(
      (await prisma.transaction.findFirstOrThrow({ where: { gatewayRef: paymentId } })).status,
    ).toBe("FAILED");
    await cancelBooking(c, b.id, settings);
  });

  it("only the booking's customer can pay", async () => {
    const b = await request(customers[2]!, nextDate());
    await expectCode(startDepositPayment(customers[3]!, b.id, settings), "notFound");
    await cancelBooking(customers[2]!, b.id, settings);
  });

  it("a payment that lands after the 24h hold is refunded in full and the request expires", async () => {
    const c = customers[2]!;
    const b = await request(c, nextDate());
    const { paymentId } = await startDepositPayment(c, b.id, settings);
    const late = new Date(Date.now() + 25 * HOUR);
    expect((await completeDepositPayment(paymentId, "SUCCEEDED", settings, late)).outcome).toBe(
      "refundedLate",
    );
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(after.status).toBe("EXPIRED");
    const refund = await prisma.transaction.findFirstOrThrow({
      where: { bookingId: b.id, type: "REFUND" },
    });
    expect(refund).toMatchObject({ amount: b.depositAmount, status: "SUCCEEDED" });
    expect(await prisma.calendarSlot.count({ where: { bookingId: b.id } })).toBe(0);
  });
});

describe("timeouts", () => {
  it("an unpaid request expires after 24h and frees the slot for someone else", async () => {
    const date = nextDate();
    const b = await request(customers[0]!, date);
    await runBookingTimeouts(settings, new Date(Date.now() + 23 * HOUR), { hallId });
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe(
      "AWAITING_PAYMENT",
    );
    const r = await runBookingTimeouts(settings, new Date(Date.now() + 24 * HOUR + 60_000), {
      hallId,
    });
    expect(r.expired).toBeGreaterThanOrEqual(1);
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe(
      "EXPIRED",
    );
    expect(await prisma.calendarSlot.count({ where: { bookingId: b.id } })).toBe(0);
    await expectCode(startDepositPayment(customers[0]!, b.id, settings), "bookingExpired");
    const next = await request(customers[1]!, date);
    await cancelBooking(customers[1]!, next.id, settings);
  });

  it("a paid request the hall ignores for 48h is auto-rejected with a full refund", async () => {
    const b = await paidBooking(customers[0]!, nextDate());
    const later = new Date(Date.now() + 48 * HOUR + 60_000);
    await expectCode(confirmBooking(manager, b.id, settings, later), "confirmDeadlinePassed");
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(after.status).toBe("REJECTED");
    expect(after.rejectionReason).toBeNull();
    expect(after.refundAmount).toBe(b.depositAmount);
    const refund = await prisma.transaction.findFirstOrThrow({
      where: { bookingId: b.id, type: "REFUND" },
    });
    expect(refund.amount).toBe(b.depositAmount);
    expect(
      await prisma.auditLog.count({ where: { entityId: b.id, action: "BOOKING_AUTO_REJECTED" } }),
    ).toBe(1);
  });

  it("a confirmed booking becomes COMPLETED after the event date", async () => {
    const date = nextDate();
    const b = await paidBooking(customers[1]!, date);
    await confirmBooking(manager, b.id, settings);
    const dayAfter = new Date(parseIsoDate(addDays(date, 1))!.getTime() + 12 * HOUR);
    await runBookingTimeouts(settings, dayAfter, { bookingId: b.id });
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe(
      "COMPLETED",
    );
  });
});

describe("hall decision", () => {
  it("only the hall's own manager confirms; the slot becomes BOOKED; phone shown only then", async () => {
    const c = customers[3]!;
    const b = await paidBooking(c, nextDate());
    await expectCode(confirmBooking(otherManager, b.id, settings), "forbidden");
    await expectCode(confirmBooking(c, b.id, settings), "forbidden");

    const listed = (await getHallBookings(manager)).find((x) => x.id === b.id)!;
    expect(listed.customerPhone).toBeNull();

    await confirmBooking(manager, b.id, settings);
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(after.status).toBe("CONFIRMED");
    expect((await prisma.calendarSlot.findFirstOrThrow({ where: { bookingId: b.id } })).state).toBe(
      "BOOKED",
    );
    const shown = (await getHallBookings(manager)).find((x) => x.id === b.id)!;
    expect(shown.customerPhone).not.toBeNull();
    expect(await getHallBookings(otherManager)).toEqual([]);

    // Confirming twice is not a transition.
    await expectCode(confirmBooking(manager, b.id, settings), "invalidBookingTransition");
  });

  it("rejection needs a reason, refunds 100% and frees the slot", async () => {
    const date = nextDate();
    const b = await paidBooking(customers[4]!, date);
    await expectCode(
      rejectBooking(manager, { bookingId: b.id, reason: "" }, settings),
      "validation",
    );
    await rejectBooking(manager, { bookingId: b.id, reason: "القاعة تحت الصيانة" }, settings);
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(after).toMatchObject({ status: "REJECTED", rejectionReason: "القاعة تحت الصيانة" });
    const money = await prisma.transaction.findMany({
      where: { bookingId: b.id },
      orderBy: { createdAt: "asc" },
    });
    expect(money.map((m) => [m.type, m.status, m.amount])).toEqual([
      ["DEPOSIT", "SUCCEEDED", b.depositAmount],
      ["REFUND", "SUCCEEDED", b.depositAmount],
    ]);
    const again = await request(customers[0]!, date);
    await cancelBooking(customers[0]!, again.id, settings);
  });

  it("cannot reject an unpaid request", async () => {
    const b = await request(customers[4]!, nextDate());
    await expectCode(
      rejectBooking(manager, { bookingId: b.id, reason: "سبب كافٍ للرفض" }, settings),
      "invalidBookingTransition",
    );
    await cancelBooking(customers[4]!, b.id, settings);
  });
});

describe("cancellation", () => {
  async function confirmedAt(days: number, customer = customers[0]!) {
    const b = await paidBooking(customer, nextDate(days));
    await confirmBooking(manager, b.id, settings);
    return b;
  }

  it("customer: ≥30 days 100%, 15–29 days 50%, <15 days 0%", async () => {
    const cases: [number, number][] = [
      [45, 100],
      [20, 50],
      [10, 0],
    ];
    for (const [days, percent] of cases) {
      const b = await confirmedAt(days);
      const quote = await cancelBooking(customers[0]!, b.id, settings);
      const expected = Math.round((b.depositAmount * percent) / 100);
      expect(quote).toMatchObject({
        allowed: true,
        refundPercent: percent,
        refundAmount: expected,
      });
      const after = await prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
      expect(after).toMatchObject({
        status: "CANCELLED",
        cancelledBy: "CUSTOMER",
        refundAmount: expected,
      });
      const refunds = await prisma.transaction.findMany({
        where: { bookingId: b.id, type: "REFUND" },
      });
      expect(refunds.map((r) => r.amount)).toEqual(expected > 0 ? [expected] : []);
      expect(await prisma.calendarSlot.count({ where: { bookingId: b.id } })).toBe(0);
    }
  });

  it("tiers are counted from the day of cancellation", async () => {
    const b = await confirmedAt(45, customers[1]!);
    // 20 days later only 25 days remain: 50%.
    const quote = await cancelBooking(
      customers[1]!,
      b.id,
      settings,
      new Date(Date.now() + 20 * DAY),
    );
    expect(quote).toMatchObject({ refundPercent: 50 });
  });

  it("before the hall confirms, the customer gets 100%; before paying, nothing moves", async () => {
    const paid = await paidBooking(customers[2]!, nextDate(3));
    expect(await cancelBooking(customers[2]!, paid.id, settings)).toMatchObject({
      refundPercent: 100,
    });
    const unpaid = await request(customers[2]!, nextDate());
    await cancelBooking(customers[2]!, unpaid.id, settings);
    expect(await prisma.transaction.count({ where: { bookingId: unpaid.id } })).toBe(0);
    expect(
      (await prisma.booking.findUniqueOrThrow({ where: { id: unpaid.id } })).refundAmount,
    ).toBeNull();
  });

  it("the hall refunds 100% of a confirmed booking; cannot cancel before confirming", async () => {
    const pending = await paidBooking(customers[3]!, nextDate());
    await expectCode(cancelBooking(manager, pending.id, settings), "notCancellable");
    await expectCode(cancelBooking(otherManager, pending.id, settings), "forbidden");
    await expectCode(cancelBooking(customers[4]!, pending.id, settings), "notFound");
    await rejectBooking(manager, { bookingId: pending.id, reason: "تعارض في الجدول" }, settings);

    const b = await confirmedAt(5, customers[3]!);
    expect(await cancelBooking(manager, b.id, settings)).toMatchObject({
      refundPercent: 100,
      refundAmount: b.depositAmount,
    });
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).cancelledBy).toBe(
      "HALL",
    );
    await expectCode(cancelBooking(customers[3]!, b.id, settings), "notCancellable");
  });

  it("every money movement and decision is audited", async () => {
    const b = await confirmedAt(50, customers[4]!);
    await cancelBooking(customers[4]!, b.id, settings);
    const actions = (
      await prisma.auditLog.findMany({ where: { entityId: b.id }, orderBy: { createdAt: "asc" } })
    ).map((a) => a.action);
    expect(actions).toEqual([
      "DEPOSIT_RECEIVED",
      "BOOKING_PAID",
      "BOOKING_CONFIRMED",
      "BOOKING_CANCELLED",
      "REFUND_ISSUED",
    ]);
  });

  it("if the gateway refuses the refund, nothing changes and the cancel can be retried", async () => {
    const b = await paidBooking(customers[5]!, nextDate());
    class FailingRefunds extends MockPaymentProvider {
      override async refund(): Promise<{ refundId: string }> {
        throw new Error("gateway down");
      }
    }
    setPaymentProviderForTests(new FailingRefunds());
    try {
      await expect(cancelBooking(customers[5]!, b.id, settings)).rejects.toThrow("gateway down");
    } finally {
      setPaymentProviderForTests(null);
    }
    const unchanged = await prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(unchanged.status).toBe("AWAITING_HALL_CONFIRMATION");
    expect(await prisma.calendarSlot.count({ where: { bookingId: b.id } })).toBe(1);
    expect(await cancelBooking(customers[5]!, b.id, settings)).toMatchObject({
      refundPercent: 100,
    });
  });
});
