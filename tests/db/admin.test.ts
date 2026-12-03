/**
 * Phase 6 site admin rules against a real database, through the same service
 * functions the server actions call:
 *  - bank-transfer deposits: receipt upload, frozen hold, verify / reject (C-08, A-03);
 *  - refunds of bank-transfer deposits wait for the admin (A-05);
 *  - payouts: commission + hall share, once, only when due, never during a
 *    dispute or with a refund still to send, also under concurrency (A-04);
 *  - extra refunds capped at what the platform holds (A-05);
 *  - disputes opened by the parties and resolved inside the state machine (A-07);
 *  - user suspension (A-02), settings (A-06), featured halls (A-09);
 *  - every admin and money action is audited (A-12), only admins may act.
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
  submitBankReceipt,
  type Actor,
} from "@/server/bookings/service";
import { AdminError } from "@/server/admin/errors";
import { reviewBankReceipt } from "@/server/admin/payments";
import {
  adminCancelBooking,
  completeBankRefund,
  issueExtraRefund,
  listSettlements,
  releasePayout,
} from "@/server/admin/finance";
import { openDispute, resolveDispute } from "@/server/admin/disputes";
import { setUserStatus } from "@/server/admin/users";
import { updateSettingsSection } from "@/server/admin/settings";
import { setHallFeatured } from "@/server/admin/content";
import { listPayoutAccountRequests, reviewPayoutAccount } from "@/server/admin/payout-accounts";
import { setPayoutAccount } from "@/server/hall-dashboard/finance";
import { DashboardError } from "@/server/hall-dashboard/access";
import { MockPaymentProvider, setPaymentProviderForTests } from "@/server/providers/payment";
import { setStorage, type StorageProvider } from "@/server/storage";
import { purgeTestAuditRows } from "./audit-cleanup";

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

const prisma = new PrismaClient();
const settings = { ...DEFAULT_SETTINGS };
const today = todayIn(settings.timezone);
const suffix = String(Date.now()).slice(-7);
const HOUR = 3_600_000;
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);

let admin: Actor;
let manager: Actor;
let otherManager: Actor;
let customer: Actor;
let customer2: Actor;
let hallId = "";
let draftHallId = "";
const userIds: string[] = [];
const hallIds: string[] = [];
const settingKeys = [
  "depositPercent",
  "commissionPercent",
  "payoutTiming",
  "currency",
  "cities",
  "amenities",
];
let savedSettings: { key: string; value: unknown }[] = [];
let dayOffset = 50;
const nextDate = () => addDays(today, dayOffset++);

async function expectAdmin(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toSatisfy((e) => e instanceof AdminError && e.code === code);
}
async function expectBooking(p: Promise<unknown>, code: string) {
  await expect(p).rejects.toSatisfy((e) => e instanceof BookingError && e.code === code);
}

async function mkUser(role: Actor["role"], i: number): Promise<Actor> {
  const u = await prisma.user.create({
    data: {
      name: `Admin test ${role} ${i}`,
      email: `adm-${role.toLowerCase()}-${i}-${suffix}@munasaba.test`,
      role,
    },
  });
  userIds.push(u.id);
  return { id: u.id, role: u.role, status: u.status };
}

async function mkHall(managerId: string, name: string, status: "APPROVED" | "DRAFT" = "APPROVED") {
  const h = await prisma.hall.create({
    data: {
      managerId,
      name,
      slug: `adm-${suffix}-${hallIds.length}`,
      city: "الرياض",
      area: "الملقا",
      capacityMin: status === "DRAFT" ? 0 : 50,
      capacityMax: status === "DRAFT" ? 0 : 300,
      type: "MIXED",
      description: "قاعة وهمية لاختبارات لوحة الإدارة.",
      status,
      pricing: {
        create: (["MORNING", "EVENING", "FULL_DAY"] as const).flatMap((period) =>
          (["WEEKDAY", "WEEKEND"] as const).map((dayType) => ({
            period,
            dayType,
            price: 1_000_000,
          })),
        ),
      },
    },
  });
  hallIds.push(h.id);
  return h.id;
}

const request = (c: Actor, date: string, now?: Date) =>
  createBooking(c, { hallId, date, period: "EVENING", guests: 100 }, settings, now);

async function paidByGateway(c: Actor, date: string) {
  const b = await request(c, date);
  const { paymentId } = await startDepositPayment(c, b.id, settings);
  await completeDepositPayment(paymentId, "SUCCEEDED", settings);
  return b;
}

async function paidByBank(c: Actor, date: string) {
  const b = await request(c, date);
  const receipt = await submitBankReceipt(c, b.id, { bytes: PNG, name: "r.png" }, settings);
  await reviewBankReceipt(admin, { transactionId: receipt.id, approve: true }, settings);
  return b;
}

/** A confirmed booking whose event date has passed (COMPLETED). */
async function completed(c: Actor) {
  const date = nextDate();
  const b = await paidByGateway(c, date);
  await confirmBooking(manager, b.id, settings);
  const after = new Date(parseIsoDate(addDays(date, 2))!.getTime() + 12 * HOUR);
  await runBookingTimeouts(settings, after, { bookingId: b.id });
  return prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
}

const txns = (bookingId: string) =>
  prisma.transaction.findMany({ where: { bookingId }, orderBy: { createdAt: "asc" } });

beforeAll(async () => {
  setPaymentProviderForTests(new MockPaymentProvider());
  setStorage(new MemoryStorage());
  savedSettings = (await prisma.setting.findMany({ where: { key: { in: settingKeys } } })).map(
    (s) => ({ key: s.key, value: s.value }),
  );
  admin = await mkUser("ADMIN", 0);
  manager = await mkUser("HALL_MANAGER", 0);
  otherManager = await mkUser("HALL_MANAGER", 1);
  customer = await mkUser("CUSTOMER", 0);
  customer2 = await mkUser("CUSTOMER", 1);
  hallId = await mkHall(manager.id, "قاعة اختبار الإدارة");
  draftHallId = await mkHall(otherManager.id, "مسودة", "DRAFT");
});

afterAll(async () => {
  await prisma.setting.deleteMany({ where: { key: { in: settingKeys } } });
  for (const s of savedSettings)
    await prisma.setting.create({ data: { key: s.key, value: s.value as object } });
  const ids = (
    await prisma.booking.findMany({ where: { hallId: { in: hallIds } }, select: { id: true } })
  ).map((b) => b.id);
  const disputeIds = (
    await prisma.dispute.findMany({ where: { bookingId: { in: ids } }, select: { id: true } })
  ).map((d) => d.id);
  await purgeTestAuditRows(prisma, {
    OR: [
      { entityId: { in: [...ids, ...hallIds, ...userIds, ...disputeIds] } },
      { actorId: { in: userIds } },
    ],
  });
  await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.dispute.deleteMany({ where: { bookingId: { in: ids } } });
  await prisma.transaction.deleteMany({ where: { bookingId: { in: ids } } });
  await prisma.calendarSlot.deleteMany({ where: { hallId: { in: hallIds } } });
  await prisma.booking.deleteMany({ where: { hallId: { in: hallIds } } });
  await prisma.hall.deleteMany({ where: { id: { in: hallIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  setStorage(null);
  await prisma.$disconnect();
});

describe("bank-transfer deposits (C-08, A-03)", () => {
  it("a receipt freezes the hold past its deadline, and verifying it moves the booking on", async () => {
    const date = nextDate();
    const createdAt = new Date(Date.now() - 23 * HOUR);
    const b = await request(customer, date, createdAt);
    const receipt = await submitBankReceipt(
      customer,
      b.id,
      { bytes: PNG, name: "r.png" },
      settings,
    );
    expect(receipt).toMatchObject({ type: "DEPOSIT", method: "BANK_TRANSFER", status: "PENDING" });

    // Past the 24h deadline the hold does not expire while the admin reviews.
    const later = new Date(Date.now() + 3 * HOUR);
    await runBookingTimeouts(settings, later, { bookingId: b.id });
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe(
      "AWAITING_PAYMENT",
    );
    // No second receipt, no gateway payment, no cancellation meanwhile.
    await expectBooking(
      submitBankReceipt(customer, b.id, { bytes: PNG, name: "r2.png" }, settings),
      "receiptPending",
    );
    await expectBooking(startDepositPayment(customer, b.id, settings), "receiptPending");
    await expectBooking(cancelBooking(customer, b.id, settings), "receiptPending");

    // Only an admin reviews receipts.
    await expectAdmin(
      reviewBankReceipt(manager, { transactionId: receipt.id, approve: true }, settings),
      "forbidden",
    );
    const r = await reviewBankReceipt(
      admin,
      { transactionId: receipt.id, approve: true },
      settings,
      later,
    );
    expect(r.outcome).toBe("paid");
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(after.status).toBe("AWAITING_HALL_CONFIRMATION");
    expect(after.confirmDeadline).not.toBeNull();
    await expectAdmin(
      reviewBankReceipt(admin, { transactionId: receipt.id, approve: true }, settings),
      "receiptAlreadyReviewed",
    );
    const audit = await prisma.auditLog.findMany({
      where: { entityId: b.id },
      select: { action: true },
    });
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining(["BANK_RECEIPT_SUBMITTED", "BANK_RECEIPT_VERIFIED", "BOOKING_PAID"]),
    );
  });

  it("a rejected receipt needs a note, tells the customer, and the hold runs on to its deadline", async () => {
    const date = nextDate();
    const createdAt = new Date(Date.now() - 23 * HOUR);
    const b = await request(customer, date, createdAt);
    const receipt = await submitBankReceipt(
      customer,
      b.id,
      { bytes: PNG, name: "r.png" },
      settings,
    );
    await expectAdmin(
      reviewBankReceipt(admin, { transactionId: receipt.id, approve: false, note: "" }, settings),
      "validation",
    );
    await reviewBankReceipt(
      admin,
      { transactionId: receipt.id, approve: false, note: "المبلغ لم يصل الحساب" },
      settings,
    );
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: receipt.id } })).status).toBe(
      "FAILED",
    );
    const note = await prisma.notification.findFirst({
      where: { channel: "IN_APP", userId: customer.id, type: "BANK_RECEIPT_REJECTED" },
    });
    expect(note?.body).toContain("المبلغ لم يصل الحساب");
    await runBookingTimeouts(settings, new Date(Date.now() + 2 * HOUR), { bookingId: b.id });
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe(
      "EXPIRED",
    );
  });

  it("refuses receipts that are not images or PDFs, and other customers' bookings", async () => {
    const b = await request(customer, nextDate());
    await expectBooking(
      submitBankReceipt(
        customer,
        b.id,
        { bytes: new TextEncoder().encode("hello"), name: "x.txt" },
        settings,
      ),
      "fileType",
    );
    await expectBooking(
      submitBankReceipt(customer2, b.id, { bytes: PNG, name: "r.png" }, settings),
      "notFound",
    );
    await expectBooking(
      submitBankReceipt(
        customer,
        b.id,
        { bytes: PNG, name: "r.png" },
        {
          ...settings,
          bankTransfer: { ...settings.bankTransfer, enabled: false },
        },
      ),
      "bankTransferDisabled",
    );
  });

  it("a refund of a bank-transfer deposit waits for the admin to send it", async () => {
    const b = await paidByBank(customer, nextDate());
    await rejectBooking(manager, { bookingId: b.id, reason: "القاعة مغلقة للصيانة" }, settings);
    const refund = (await txns(b.id)).find((x) => x.type === "REFUND")!;
    expect(refund).toMatchObject({
      status: "PENDING",
      method: "BANK_TRANSFER",
      amount: b.depositAmount,
    });
    await expectAdmin(
      completeBankRefund(manager, { transactionId: refund.id }, settings),
      "forbidden",
    );
    await completeBankRefund(admin, { transactionId: refund.id, reference: "TRX-1" }, settings);
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: refund.id } })).status).toBe(
      "SUCCEEDED",
    );
    await expectAdmin(
      completeBankRefund(admin, { transactionId: refund.id }, settings),
      "refundAlreadySent",
    );
    const sent = await prisma.auditLog.findFirst({
      where: { entityId: b.id, action: "REFUND_SENT" },
    });
    expect(sent?.after).toMatchObject({ reference: "TRX-1" });
  });
});

describe("payouts (A-04)", () => {
  it("releases commission on the total and the hall's share, once", async () => {
    const b = await completed(customer);
    expect(b.status).toBe("COMPLETED");
    await expectAdmin(releasePayout(manager, { bookingId: b.id }, settings), "forbidden");
    const r = await releasePayout(admin, { bookingId: b.id, reference: "PAY-1" }, settings);
    // Total 10,000.00, deposit 25% = 2,500.00, commission 10% of total = 1,000.00.
    expect(r).toEqual({ payout: 150_000, commission: 100_000 });
    const rows = (await txns(b.id)).filter((x) => x.type === "PAYOUT" || x.type === "COMMISSION");
    expect(rows.map((x) => [x.type, x.amount, x.status])).toEqual(
      expect.arrayContaining([
        ["COMMISSION", 100_000, "SUCCEEDED"],
        ["PAYOUT", 150_000, "SUCCEEDED"],
      ]),
    );
    await expectAdmin(releasePayout(admin, { bookingId: b.id }, settings), "nothingToRelease");
    const audit = await prisma.auditLog.findFirst({
      where: { entityId: b.id, action: "PAYOUT_RELEASED" },
    });
    expect(audit?.actorId).toBe(admin.id);
    const note = await prisma.notification.findFirst({
      where: { channel: "IN_APP", userId: manager.id, type: "PAYOUT_RELEASED" },
    });
    expect(note).not.toBeNull();
  });

  it("two admins releasing at once pay out once", async () => {
    const b = await completed(customer);
    const results = await Promise.allSettled([
      releasePayout(admin, { bookingId: b.id }, settings),
      releasePayout(admin, { bookingId: b.id }, settings),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const payouts = (await txns(b.id)).filter((x) => x.type === "PAYOUT");
    expect(payouts).toHaveLength(1);
  });

  it("is not due before the event (after-event timing) but is on confirmation timing", async () => {
    const b = await paidByGateway(customer, nextDate());
    await confirmBooking(manager, b.id, settings);
    await expectAdmin(releasePayout(admin, { bookingId: b.id }, settings), "notDue");
    const onConfirm = { ...settings, payoutTiming: "ON_CONFIRMATION" as const };
    const list = await listSettlements(admin, { status: "DUE", hallId }, onConfirm);
    expect(list.rows.some((r) => r.id === b.id)).toBe(true);
    await releasePayout(admin, { bookingId: b.id }, onConfirm);
  });

  it("is held while a refund waits to be sent", async () => {
    const b = await paidByBank(customer, nextDate());
    await confirmBooking(manager, b.id, settings);
    // The platform cancels: 100% refund, queued for a bank transfer.
    await adminCancelBooking(
      admin,
      { bookingId: b.id, reason: "إغلاق القاعة بقرار رسمي" },
      settings,
    );
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(after).toMatchObject({
      status: "CANCELLED",
      cancelledBy: "PLATFORM",
      refundAmount: b.depositAmount,
    });
    await expectAdmin(releasePayout(admin, { bookingId: b.id }, settings), "nothingToRelease");
  });
});

describe("extra refunds (A-05)", () => {
  it("refunds up to what the platform holds, never more", async () => {
    const b = await completed(customer);
    await expectAdmin(
      issueExtraRefund(
        admin,
        { bookingId: b.id, amount: "2500.01", reason: "تعويض عن خلل" },
        settings,
      ),
      "amountTooHigh",
    );
    await issueExtraRefund(
      admin,
      { bookingId: b.id, amount: "500", reason: "تعويض عن خلل" },
      settings,
    );
    const refund = (await txns(b.id)).find((x) => x.type === "REFUND")!;
    expect(refund).toMatchObject({ amount: 50_000, status: "SUCCEEDED", method: "GATEWAY" });
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).refundAmount).toBe(
      50_000,
    );
    // Commission is still 10% of the total, the hall's share shrinks.
    const r = await releasePayout(admin, { bookingId: b.id }, settings);
    expect(r).toEqual({ commission: 100_000, payout: 100_000 });
  });
});

describe("disputes (A-07)", () => {
  it("only the booking's parties open one; it holds the payout until resolved", async () => {
    const b = await completed(customer);
    await expectAdmin(
      openDispute(customer2, { bookingId: b.id, reason: "مشكلة في الصوتيات أثناء الحفل" }),
      "notFound",
    );
    await expectAdmin(
      openDispute(otherManager, { bookingId: b.id, reason: "مشكلة في الصوتيات أثناء الحفل" }),
      "notFound",
    );
    const d = await openDispute(customer, {
      bookingId: b.id,
      reason: "مشكلة في الصوتيات أثناء الحفل",
    });
    await expectAdmin(
      openDispute(manager, { bookingId: b.id, reason: "العميل تأخر عن موعد الخروج" }),
      "notDisputable",
    );
    await expectAdmin(releasePayout(admin, { bookingId: b.id }, settings), "disputeOpen");

    await expectAdmin(
      resolveDispute(
        admin,
        { disputeId: d.id, action: "CONFIRM_BOOKING", resolution: "لا ينطبق" },
        settings,
      ),
      "actionNotAllowed",
    );
    await resolveDispute(
      admin,
      { disputeId: d.id, action: "REFUND", amount: "300", resolution: "تعويض جزئي للعميل" },
      settings,
    );
    const resolved = await prisma.dispute.findUniqueOrThrow({ where: { id: d.id } });
    expect(resolved).toMatchObject({
      status: "RESOLVED",
      action: "REFUND",
      refundAmount: 30_000,
      resolvedById: admin.id,
    });
    await expectAdmin(
      resolveDispute(admin, { disputeId: d.id, action: "NONE", resolution: "مرة أخرى" }, settings),
      "disputeResolved",
    );
    const r = await releasePayout(admin, { bookingId: b.id }, settings);
    expect(r.payout).toBe(120_000);
  });

  it("can confirm a paid request the hall has not answered", async () => {
    const b = await paidByGateway(customer, nextDate());
    const d = await openDispute(customer, {
      bookingId: b.id,
      reason: "القاعة لا ترد على الاتصالات",
    });
    await resolveDispute(
      admin,
      { disputeId: d.id, action: "CONFIRM_BOOKING", resolution: "تواصلنا مع القاعة وأكدت الموعد" },
      settings,
    );
    expect((await prisma.booking.findUniqueOrThrow({ where: { id: b.id } })).status).toBe(
      "CONFIRMED",
    );
    const slot = await prisma.calendarSlot.findFirst({ where: { bookingId: b.id } });
    expect(slot?.state).toBe("BOOKED");
  });

  it("can cancel the booking with a full refund", async () => {
    const b = await paidByGateway(customer, nextDate());
    await confirmBooking(manager, b.id, settings);
    const d = await openDispute(manager, { bookingId: b.id, reason: "العميل طلب الإلغاء هاتفيًا" });
    await resolveDispute(
      admin,
      { disputeId: d.id, action: "CANCEL_BOOKING", resolution: "إلغاء باتفاق الطرفين" },
      settings,
    );
    const after = await prisma.booking.findUniqueOrThrow({ where: { id: b.id } });
    expect(after).toMatchObject({
      status: "CANCELLED",
      cancelledBy: "PLATFORM",
      refundAmount: b.depositAmount,
    });
  });

  it("cannot be opened before the deposit is paid", async () => {
    const b = await request(customer, nextDate());
    await expectAdmin(
      openDispute(customer, { bookingId: b.id, reason: "لم أدفع بعد ولكن لدي مشكلة" }),
      "notDisputable",
    );
  });
});

describe("users (A-02)", () => {
  it("suspends and reactivates with a note, never an admin or yourself", async () => {
    await expectAdmin(
      setUserStatus(admin, { userId: customer2.id, status: "SUSPENDED" }),
      "validation",
    );
    await setUserStatus(admin, {
      userId: customer2.id,
      status: "SUSPENDED",
      note: "مخالفة الشروط",
    });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: customer2.id } })).status).toBe(
      "SUSPENDED",
    );
    await setUserStatus(admin, { userId: customer2.id, status: "ACTIVE" });
    expect((await prisma.user.findUniqueOrThrow({ where: { id: customer2.id } })).status).toBe(
      "ACTIVE",
    );
    await expectAdmin(
      setUserStatus(admin, { userId: admin.id, status: "SUSPENDED", note: "اختبار" }),
      "cannotSuspendSelf",
    );
    const other = await mkUser("ADMIN", 1);
    await expectAdmin(
      setUserStatus(admin, { userId: other.id, status: "SUSPENDED", note: "اختبار" }),
      "cannotSuspendAdmin",
    );
    await expectAdmin(
      setUserStatus(manager, { userId: customer2.id, status: "SUSPENDED", note: "اختبار" }),
      "forbidden",
    );
    const audit = await prisma.auditLog.findMany({
      where: { entityId: customer2.id },
      select: { action: true },
    });
    expect(audit.map((a) => a.action)).toEqual(["USER_SUSPENDED", "USER_REACTIVATED"]);
  });
});

describe("settings (A-06), content (A-09) and payout accounts", () => {
  it("saves a section with an audit row; only admins", async () => {
    const input = {
      depositPercent: "30",
      commissionPercent: "12.5",
      payoutTiming: "ON_CONFIRMATION",
      currency: "SAR",
    };
    await expectAdmin(updateSettingsSection(manager, "money", input), "forbidden");
    await expectAdmin(
      updateSettingsSection(admin, "money", { ...input, depositPercent: "0" }),
      "validation",
    );
    await expectAdmin(updateSettingsSection(admin, "nope", input), "validation");
    await updateSettingsSection(admin, "money", input);
    const rows = await prisma.setting.findMany({
      where: { key: { in: ["depositPercent", "commissionPercent", "payoutTiming"] } },
    });
    expect(Object.fromEntries(rows.map((r) => [r.key, r.value]))).toEqual({
      depositPercent: 30,
      commissionPercent: 12.5,
      payoutTiming: "ON_CONFIRMATION",
    });
    const audit = await prisma.auditLog.findFirst({
      where: { entityType: "Setting", entityId: "money", actorId: admin.id },
      orderBy: { createdAt: "desc" },
    });
    expect(audit?.before).toMatchObject({ depositPercent: 25 });
    expect(audit?.after).toMatchObject({ depositPercent: 30 });
  });

  it("refuses to drop a city or area that a hall uses", async () => {
    await expectAdmin(
      updateSettingsSection(admin, "places", { cities: "جدة: الشاطئ", amenities: "مواقف" }),
      "placeInUse",
    );
  });

  it("features approved halls only", async () => {
    await setHallFeatured(admin, { hallId, featured: true });
    expect((await prisma.hall.findUniqueOrThrow({ where: { id: hallId } })).featured).toBe(true);
    await expectAdmin(
      setHallFeatured(admin, { hallId: draftHallId, featured: true }),
      "actionNotAllowed",
    );
    await expectAdmin(setHallFeatured(manager, { hallId, featured: false }), "forbidden");
  });

  it("a payout account goes live only after the admin approves it (X-25)", async () => {
    const hall = () => prisma.hall.findUniqueOrThrow({ where: { id: hallId } });
    const first = "SA0380000000608010167519";
    const second = "SA7380000000608010167520";

    // The manager's request is held as pending; nothing is payable to it yet.
    await setPayoutAccount(manager, {
      hallId,
      accountName: "مؤسسة القاعة",
      iban: "SA03 8000 0000 6080 1016 7519",
    });
    expect(await hall()).toMatchObject({ iban: null, pendingIban: first });
    expect((await listPayoutAccountRequests(admin)).map((h) => h.id)).toContain(hallId);
    const admins = await prisma.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" } });
    const note = await prisma.notification.findFirst({
      where: { channel: "IN_APP", userId: admins[0]!.id, type: "PAYOUT_ACCOUNT_REQUESTED" },
      orderBy: { createdAt: "desc" },
    });
    expect(note).toBeTruthy();

    // Only the hall's own manager may ask, with a valid IBAN; only an admin decides.
    await expect(
      setPayoutAccount(otherManager, { hallId, accountName: "محتال", iban: second }),
    ).rejects.toBeInstanceOf(DashboardError);
    await expect(
      setPayoutAccount(manager, {
        hallId,
        accountName: "مؤسسة القاعة",
        iban: "SA0480000000608010167519",
      }),
    ).rejects.toSatisfy(
      (e) => e instanceof DashboardError && e.fieldErrors?.iban === "invalidIban",
    );
    await expectAdmin(reviewPayoutAccount(manager, { hallId, approve: true }), "forbidden");
    await expectAdmin(
      reviewPayoutAccount(admin, { hallId, approve: false, note: "" }),
      "validation",
    );

    await reviewPayoutAccount(admin, { hallId, approve: true });
    expect(await hall()).toMatchObject({
      iban: first,
      payoutAccountName: "مؤسسة القاعة",
      pendingIban: null,
    });

    // A later change keeps the approved account in use; a rejection drops the request.
    await setPayoutAccount(manager, { hallId, accountName: "حساب آخر", iban: second });
    expect(await hall()).toMatchObject({ iban: first, pendingIban: second });
    await reviewPayoutAccount(admin, { hallId, approve: false, note: "الاسم لا يطابق السجل" });
    expect(await hall()).toMatchObject({ iban: first, pendingIban: null });
    await expectAdmin(reviewPayoutAccount(admin, { hallId, approve: true }), "actionNotAllowed");

    // Asking for the approved account again withdraws a pending request.
    await setPayoutAccount(manager, { hallId, accountName: "حساب آخر", iban: second });
    await setPayoutAccount(manager, { hallId, accountName: "مؤسسة القاعة", iban: first });
    expect(await hall()).toMatchObject({ iban: first, pendingIban: null });

    const audit = await prisma.auditLog.findMany({
      where: { entityId: hallId, action: { startsWith: "PAYOUT_ACCOUNT_" } },
      orderBy: { createdAt: "asc" },
    });
    expect(audit.map((a) => a.action)).toEqual([
      "PAYOUT_ACCOUNT_REQUESTED",
      "PAYOUT_ACCOUNT_APPROVED",
      "PAYOUT_ACCOUNT_REQUESTED",
      "PAYOUT_ACCOUNT_REJECTED",
      "PAYOUT_ACCOUNT_REQUESTED",
      "PAYOUT_ACCOUNT_WITHDRAWN",
    ]);
    expect(JSON.stringify(audit.map((a) => [a.before, a.after]))).not.toContain("6080");
  });
});
