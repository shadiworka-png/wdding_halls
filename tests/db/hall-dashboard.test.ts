/**
 * Phase 5 hall dashboard rules against a real database, through the same
 * service functions the server actions call:
 *  - closing / re-opening periods (H-06) never takes a slot from a customer,
 *    also under concurrency, and closed slots refuse booking requests;
 *  - staff rights (H-14): view only, blocking only when granted, never
 *    finances, decisions, packages or other halls;
 *  - finances and the balance paid at the hall (H-09, H-10);
 *  - packages and services (H-05), the bookings list (H-08) and reports (H-12).
 * Run with: npm run test:db  (needs DATABASE_URL and migrations applied)
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { DEFAULT_SETTINGS } from "@/server/settings/defaults";
import { addDays, parseIsoDate, todayIn } from "@/lib/dates";
import {
  BookingError,
  completeDepositPayment,
  confirmBooking,
  createBooking,
  startDepositPayment,
  type Actor,
} from "@/server/bookings/service";
import { DashboardError } from "@/server/hall-dashboard/access";
import { blockSlot, unblockSlot } from "@/server/hall-dashboard/calendar";
import { savePackage, saveService, setCatalogItemActive } from "@/server/hall-dashboard/catalog";
import { getHallFinances, recordBalancePaid } from "@/server/hall-dashboard/finance";
import { getHallBookingDetail, listHallBookings } from "@/server/hall-dashboard/bookings";
import { getHallReport } from "@/server/hall-dashboard/reports";
import {
  inviteStaff,
  listStaff,
  removeStaffLink,
  updateStaffLink,
} from "@/server/hall-dashboard/staff";
import { MockPaymentProvider, setPaymentProviderForTests } from "@/server/providers/payment";
import { purgeTestAuditRows } from "./audit-cleanup";

const prisma = new PrismaClient();
const settings = { ...DEFAULT_SETTINGS };
const today = todayIn(settings.timezone);
const suffix = String(Date.now()).slice(-7);

let manager: Actor;
let otherManager: Actor;
let customer: Actor;
let customer2: Actor;
let staff: Actor;
let hallId = "";
let otherHallId = "";
const userIds: string[] = [];
const hallIds: string[] = [];
let dayOffset = 40;
const nextDate = () => addDays(today, dayOffset++);

async function expectDashboard(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toSatisfy((e) => e instanceof DashboardError && e.code === code);
}
async function expectBooking(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toSatisfy((e) => e instanceof BookingError && e.code === code);
}

async function mkUser(role: Actor["role"], i: number, phone?: string): Promise<Actor> {
  const u = await prisma.user.create({
    data: {
      name: `Dashboard test ${role} ${i}`,
      email: `dash-${role.toLowerCase()}-${i}-${suffix}@munasaba.test`,
      phone: phone ?? null,
      role,
    },
  });
  userIds.push(u.id);
  return { id: u.id, role: u.role, status: u.status };
}

async function mkHall(managerId: string, name: string) {
  const h = await prisma.hall.create({
    data: {
      managerId,
      name,
      slug: `dash-${name.length}-${suffix}-${hallIds.length}`,
      city: "الرياض",
      area: "الملقا",
      capacityMin: 50,
      capacityMax: 300,
      type: "MIXED",
      description: "قاعة وهمية لاختبارات لوحة القاعة.",
      status: "APPROVED",
      pricing: {
        create: (["MORNING", "EVENING", "FULL_DAY"] as const).flatMap((period, i) =>
          (["WEEKDAY", "WEEKEND"] as const).map((dayType) => ({
            period,
            dayType,
            price: (i + 1) * 1_000_000,
          })),
        ),
      },
    },
  });
  hallIds.push(h.id);
  return h.id;
}

function request(
  c: Actor,
  date: string,
  period: "MORNING" | "EVENING" | "FULL_DAY" = "EVENING",
  extra = {},
) {
  return createBooking(c, { hallId, date, period, guests: 100, ...extra }, settings);
}

async function paid(
  c: Actor,
  date: string,
  period: "MORNING" | "EVENING" | "FULL_DAY" = "EVENING",
) {
  const b = await request(c, date, period);
  const { paymentId } = await startDepositPayment(c, b.id, settings);
  await completeDepositPayment(paymentId, "SUCCEEDED", settings);
  return b;
}

beforeAll(async () => {
  setPaymentProviderForTests(new MockPaymentProvider());
  manager = await mkUser("HALL_MANAGER", 0);
  otherManager = await mkUser("HALL_MANAGER", 1);
  customer = await mkUser("CUSTOMER", 0, `+96655${suffix}1`);
  customer2 = await mkUser("CUSTOMER", 1, `+96655${suffix}2`);
  staff = await mkUser("HALL_STAFF", 0, `+96655${suffix}3`);
  hallId = await mkHall(manager.id, "قاعة لوحة الاختبار");
  otherHallId = await mkHall(otherManager.id, "قاعة مدير آخر");
});

afterAll(async () => {
  const bookings = await prisma.booking.findMany({
    where: { hallId: { in: hallIds } },
    select: { id: true },
  });
  const ids = bookings.map((b) => b.id);
  await purgeTestAuditRows(prisma, {
    OR: [{ entityId: { in: [...ids, ...hallIds, ...userIds] } }, { actorId: { in: userIds } }],
  });
  const created = await prisma.user.findMany({
    where: { phone: { startsWith: `+96656${suffix}` } },
    select: { id: true },
  });
  const allUsers = [...userIds, ...created.map((u) => u.id)];
  await prisma.notification.deleteMany({ where: { userId: { in: allUsers } } });
  await prisma.transaction.deleteMany({ where: { bookingId: { in: ids } } });
  await prisma.calendarSlot.deleteMany({ where: { hallId: { in: hallIds } } });
  await prisma.bookingService.deleteMany({ where: { bookingId: { in: ids } } });
  await prisma.booking.deleteMany({ where: { hallId: { in: hallIds } } });
  await prisma.hall.deleteMany({ where: { id: { in: hallIds } } });
  await prisma.user.deleteMany({ where: { id: { in: allUsers } } });
  await prisma.$disconnect();
});

describe("closing and re-opening periods (H-06)", () => {
  it("closes a free period; customers can no longer request it, nor a FULL_DAY that overlaps", async () => {
    const date = nextDate();
    await blockSlot(manager, { hallId, date, period: "EVENING", reason: "صيانة" }, settings);
    const row = await prisma.calendarSlot.findFirstOrThrow({
      where: { hallId, date: parseIsoDate(date)!, period: "EVENING" },
    });
    expect(row).toMatchObject({ state: "CLOSED", reason: "صيانة", bookingId: null });
    await expectBooking(request(customer, date, "EVENING"), "slotUnavailable");
    await expectBooking(request(customer, date, "FULL_DAY"), "slotUnavailable");
    // The other half of the day stays bookable.
    const morning = await request(customer, date, "MORNING");
    expect(morning.status).toBe("AWAITING_PAYMENT");
    const audit = await prisma.auditLog.findFirst({
      where: { entityId: hallId, action: "SLOT_BLOCKED", actorId: manager.id },
    });
    expect(audit).not.toBeNull();
  });

  it("closing the full day blocks both halves", async () => {
    const date = nextDate();
    await blockSlot(manager, { hallId, date, period: "FULL_DAY" }, settings);
    await expectBooking(request(customer, date, "MORNING"), "slotUnavailable");
    await expectBooking(request(customer, date, "EVENING"), "slotUnavailable");
    await expectDashboard(
      blockSlot(manager, { hallId, date, period: "MORNING" }, settings),
      "alreadyClosed",
    );
  });

  it("never closes a slot a booking holds, pending or confirmed, including through FULL_DAY", async () => {
    const date = nextDate();
    await request(customer, date, "EVENING"); // pending hold
    await expectDashboard(
      blockSlot(manager, { hallId, date, period: "EVENING" }, settings),
      "slotTaken",
    );
    await expectDashboard(
      blockSlot(manager, { hallId, date, period: "FULL_DAY" }, settings),
      "slotTaken",
    );
    await blockSlot(manager, { hallId, date, period: "MORNING" }, settings);

    const date2 = nextDate();
    const b = await paid(customer2, date2, "FULL_DAY");
    await confirmBooking(manager, b.id, settings);
    await expectDashboard(
      blockSlot(manager, { hallId, date: date2, period: "MORNING" }, settings),
      "slotTaken",
    );
  });

  it("re-opens a closed period, which customers can then book", async () => {
    const date = nextDate();
    await blockSlot(manager, { hallId, date, period: "EVENING" }, settings);
    await unblockSlot(manager, { hallId, date, period: "EVENING" }, settings);
    expect(await prisma.calendarSlot.count({ where: { hallId, date: parseIsoDate(date)! } })).toBe(
      0,
    );
    expect((await request(customer2, date, "EVENING")).status).toBe("AWAITING_PAYMENT");
    // A booking's slot is never "re-opened".
    await expectDashboard(
      unblockSlot(manager, { hallId, date, period: "EVENING" }, settings),
      "notBlocked",
    );
  });

  it("refuses past dates", async () => {
    await expectDashboard(
      blockSlot(manager, { hallId, date: addDays(today, -1), period: "EVENING" }, settings),
      "pastDate",
    );
  });

  it("a block and a booking request racing for one slot: exactly one wins", async () => {
    for (let i = 0; i < 4; i++) {
      const date = nextDate();
      const results = await Promise.allSettled([
        blockSlot(manager, { hallId, date, period: "EVENING" }, settings),
        request(customer2, date, "EVENING"),
      ]);
      const won = results.filter((r) => r.status === "fulfilled").length;
      expect(won).toBe(1);
      const rows = await prisma.calendarSlot.findMany({
        where: { hallId, date: parseIsoDate(date)!, period: "EVENING" },
      });
      expect(rows).toHaveLength(1);
      // Clean the hold so the customer stays under the unpaid-holds cap.
      await prisma.calendarSlot.deleteMany({ where: { hallId, date: parseIsoDate(date)! } });
      await prisma.booking.updateMany({
        where: { hallId, date: parseIsoDate(date)!, status: "AWAITING_PAYMENT" },
        data: { status: "CANCELLED" },
      });
    }
  });

  it("only the hall's manager, or staff granted the right, may block", async () => {
    const date = nextDate();
    await expectDashboard(
      blockSlot(otherManager, { hallId, date, period: "EVENING" }, settings),
      "notFound",
    );
    await expectDashboard(
      blockSlot(customer, { hallId, date, period: "EVENING" }, settings),
      "notFound",
    );
    await expectDashboard(
      blockSlot(staff, { hallId, date, period: "EVENING" }, settings),
      "notFound",
    );
  });
});

describe("staff (H-14)", () => {
  it("invites a new number as a HALL_STAFF account, linked to the chosen halls", async () => {
    const phone = `+96656${suffix}1`;
    const { userId } = await inviteStaff(manager, {
      name: "موظف الاستقبال",
      phone,
      hallIds: [hallId],
      canBlockDates: false,
    });
    const u = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: { staffOf: true },
    });
    expect(u).toMatchObject({ role: "HALL_STAFF", phone, passwordHash: null });
    expect(u.staffOf).toHaveLength(1);
    expect(
      await prisma.notification.count({
        where: { channel: "IN_APP", userId, type: "STAFF_INVITED" },
      }),
    ).toBe(1);
    const people = await listStaff(manager);
    expect(people.find((p) => p.user.id === userId)?.links[0]?.hall.id).toBe(hallId);
    expect((await listStaff(otherManager)).some((p) => p.user.id === userId)).toBe(false);
  });

  it("refuses a number that belongs to a customer, and halls that are not the manager's", async () => {
    const customerPhone = (await prisma.user.findUniqueOrThrow({ where: { id: customer.id } }))
      .phone!;
    await expectDashboard(
      inviteStaff(manager, { name: "موظف", phone: customerPhone, hallIds: [hallId] }),
      "phoneOtherRole",
    );
    await expectDashboard(
      inviteStaff(manager, { name: "موظف", phone: `+96656${suffix}2`, hallIds: [otherHallId] }),
      "notFound",
    );
    await expectDashboard(
      inviteStaff(staff, { name: "موظف", phone: `+96656${suffix}3`, hallIds: [hallId] }),
      "forbidden",
    );
  });

  it("staff see their hall's bookings and calendar, never money, decisions or other halls", async () => {
    const staffPhone = (await prisma.user.findUniqueOrThrow({ where: { id: staff.id } })).phone!;
    await inviteStaff(manager, {
      name: "موظفة",
      phone: staffPhone,
      hallIds: [hallId],
      canBlockDates: false,
    });
    const date = nextDate();
    const b = await paid(customer, date, "MORNING");

    const list = await listHallBookings(staff, { filter: "all" }, today);
    expect(list.some((x) => x.id === b.id)).toBe(true);
    expect(list.every((x) => x.hall.id === hallId)).toBe(true);
    const detail = await getHallBookingDetail(staff, b.code, settings);
    expect(detail?.finance).toBeNull();
    expect(detail?.transactions).toEqual([]);
    expect(detail?.customerPhone).toBeNull(); // not confirmed yet

    await expectBooking(confirmBooking(staff, b.id, settings), "forbidden");
    await expectDashboard(getHallFinances(staff, {}, settings), "forbidden");
    await expectDashboard(recordBalancePaid(staff, { bookingId: b.id }), "forbidden");
    await expectDashboard(getHallReport(staff, { year: 2027 }), "forbidden");
    await expectDashboard(savePackage(staff, { hallId, name: "باقة", price: "100" }), "forbidden");
    await expectDashboard(
      blockSlot(staff, { hallId, date: nextDate(), period: "EVENING" }, settings),
      "forbidden",
    );

    // Granted: staff may now block and re-open dates.
    const link = await prisma.hallStaff.findFirstOrThrow({ where: { hallId, userId: staff.id } });
    await updateStaffLink(manager, { staffId: link.id, canBlockDates: true });
    const d2 = nextDate();
    await blockSlot(staff, { hallId, date: d2, period: "EVENING" }, settings);
    await unblockSlot(staff, { hallId, date: d2, period: "EVENING" }, settings);

    // Other managers cannot touch this manager's staff.
    await expectDashboard(
      updateStaffLink(otherManager, { staffId: link.id, canBlockDates: false }),
      "notFound",
    );
    await expectDashboard(removeStaffLink(otherManager, { staffId: link.id }), "notFound");

    // Removed: no more access to that hall.
    await removeStaffLink(manager, { staffId: link.id });
    expect(await listHallBookings(staff, { filter: "all" }, today)).toEqual([]);
    expect(await getHallBookingDetail(staff, b.code, settings)).toBeNull();
  });
});

describe("finances and the balance paid at the hall (H-09, H-10)", () => {
  it("shows the deposit held, commission and hall share, then records the balance once", async () => {
    const date = nextDate();
    const b = await paid(customer2, date, "EVENING");
    await expectDashboard(recordBalancePaid(manager, { bookingId: b.id }), "balanceNotDue");
    await confirmBooking(manager, b.id, settings);

    const before = await getHallFinances(manager, { hallId }, settings);
    const row = before.rows.find((r) => r.id === b.id)!;
    expect(row.finance).toMatchObject({
      depositPaid: b.depositAmount,
      commission: Math.min(b.depositAmount, Math.round(b.total * 0.1)),
      hallShare: b.depositAmount - Math.min(b.depositAmount, Math.round(b.total * 0.1)),
      payoutState: "HELD",
      balanceState: "DUE",
    });
    expect(row.canRecordBalance).toBe(true);
    expect(
      (await getHallFinances(otherManager, {}, settings)).rows.some((r) => r.id === b.id),
    ).toBe(false);
    await expectDashboard(recordBalancePaid(otherManager, { bookingId: b.id }), "notFound");

    const txBefore = await prisma.transaction.count({ where: { bookingId: b.id } });
    await recordBalancePaid(manager, { bookingId: b.id });
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(after.balancePaidAt).not.toBeNull();
    expect(await prisma.transaction.count({ where: { bookingId: b.id } })).toBe(txBefore);
    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { entityId: b.id, action: "BALANCE_RECORDED" },
    });
    expect(audit.actorId).toBe(manager.id);
    await expectDashboard(recordBalancePaid(manager, { bookingId: b.id }), "balanceNotDue");

    const detail = await getHallBookingDetail(manager, b.code, settings);
    expect(detail?.finance?.balanceState).toBe("PAID");
    expect(detail?.customerPhone).not.toBeNull(); // confirmed: phone visible
  });
});

describe("packages and services (H-05)", () => {
  it("creates, edits and switches off a package; a switched-off package cannot be booked", async () => {
    const created = await savePackage(manager, {
      hallId,
      name: "باقة اختبار",
      price: "5000",
      maxGuests: "200",
      includedItems: "كوشة\nإضاءة",
    });
    expect(created).toMatchObject({
      price: 500_000,
      maxGuests: 200,
      includedItems: ["كوشة", "إضاءة"],
    });
    await savePackage(manager, {
      hallId,
      packageId: created!.id,
      name: "باقة معدلة",
      price: "6000",
    });
    expect((await prisma.package.findUniqueOrThrow({ where: { id: created!.id } })).price).toBe(
      600_000,
    );

    await setCatalogItemActive(manager, {
      hallId,
      id: created!.id,
      kind: "package",
      active: false,
    });
    await expectBooking(
      request(customer2, nextDate(), "MORNING", { packageId: created!.id }),
      "packageUnavailable",
    );
    await expectDashboard(
      savePackage(otherManager, { hallId, packageId: created!.id, name: "سرقة", price: "1" }),
      "notFound",
    );
    // Editing through another hall's id does not reach this package.
    await expectDashboard(
      savePackage(otherManager, {
        hallId: otherHallId,
        packageId: created!.id,
        name: "سرقة",
        price: "1",
      }),
      "notFound",
    );
  });

  it("creates and edits a per-guest service", async () => {
    const s = await saveService(manager, {
      hallId,
      name: "ضيافة",
      priceType: "PER_GUEST",
      price: "45",
    });
    expect(s).toMatchObject({ priceType: "PER_GUEST", price: 4_500 });
    await saveService(manager, {
      hallId,
      serviceId: s!.id,
      name: "ضيافة",
      priceType: "FLAT",
      price: "900",
    });
    expect(await prisma.service.findUniqueOrThrow({ where: { id: s!.id } })).toMatchObject({
      priceType: "FLAT",
      price: 90_000,
    });
  });
});

describe("bookings list and reports (H-08, H-12)", () => {
  it("filters by status, hall and date range, only on the user's halls", async () => {
    const date = nextDate();
    const b = await paid(customer, date, "EVENING");
    const action = await listHallBookings(manager, { filter: "action" }, today);
    expect(action.some((x) => x.id === b.id)).toBe(true);
    expect(action.every((x) => x.status === "AWAITING_HALL_CONFIRMATION")).toBe(true);
    const ranged = await listHallBookings(manager, { filter: "all", from: date, to: date }, today);
    expect(ranged.map((x) => x.id)).toContain(b.id);
    expect(ranged.every((x) => x.date.getTime() === parseIsoDate(date)!.getTime())).toBe(true);
    expect(await listHallBookings(manager, { filter: "all", hall: otherHallId }, today)).toEqual(
      [],
    );
    expect(await listHallBookings(otherManager, { filter: "all", hall: hallId }, today)).toEqual(
      [],
    );
    expect(await getHallBookingDetail(otherManager, b.code, settings)).toBeNull();
  });

  it("counts confirmed bookings in the yearly report", async () => {
    const date = nextDate();
    const b = await paid(customer, date, "MORNING");
    await confirmBooking(manager, b.id, settings);
    const year = Number(date.slice(0, 4));
    const report = await getHallReport(manager, { year, hallId });
    const month = report.months[Number(date.slice(5, 7)) - 1]!;
    expect(month.bookings).toBeGreaterThanOrEqual(1);
    expect(month.revenue).toBeGreaterThanOrEqual(b.total);
    const other = await getHallReport(otherManager, { year });
    expect(other.totals.bookings).toBe(0);
  });
});
