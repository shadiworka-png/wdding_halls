/**
 * Phase 7 notifications against a real database, through the same service
 * functions the app calls:
 *  - notify(): in-app always, email / SMS per preferences, event type and
 *    contact details (SPEC §5.3, C-16);
 *  - the outbox dispatcher: sends once, retries with back-off, gives up,
 *    never double-sends under concurrency;
 *  - booking events reach the right people (staff: operational events only);
 *  - scheduled reminders (S-04): payment, confirmation, event, balance; each
 *    sent once however often the job runs;
 *  - announcements (A-11): admin only, right audience, audited;
 *  - the bell: a user reads and marks only their own notifications.
 * Run with: npm run test:db  (needs DATABASE_URL and migrations applied)
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { DEFAULT_SETTINGS } from "@/server/settings/defaults";
import { addDays, todayIn } from "@/lib/dates";
import {
  cancelBooking,
  completeDepositPayment,
  confirmBooking,
  createBooking,
  startDepositPayment,
  type Actor,
} from "@/server/bookings/service";
import { notify } from "@/server/notifications/notify";
import { dispatchPendingNotifications } from "@/server/notifications/dispatch";
import { runReminders } from "@/server/notifications/reminders";
import { listAnnouncements, sendAnnouncement } from "@/server/notifications/announcements";
import {
  listInbox,
  markAllRead,
  openNotification,
  unreadCount,
  updatePreferences,
} from "@/server/notifications/inbox";
import { AdminError } from "@/server/admin/errors";
import { MockPaymentProvider, setPaymentProviderForTests } from "@/server/providers/payment";
import {
  setEmailProviderForTests,
  type EmailMessage,
  type EmailProvider,
} from "@/server/providers/email";
import { setSmsProviderForTests, type SmsProvider } from "@/server/providers/sms";
import { purgeTestAuditRows } from "./audit-cleanup";

class RecordingEmail implements EmailProvider {
  sent: EmailMessage[] = [];
  failNext = 0;
  delayMs = 0;
  async send(m: EmailMessage) {
    if (this.delayMs) await new Promise((r) => setTimeout(r, this.delayMs));
    if (this.failNext > 0) {
      this.failNext--;
      throw new Error("provider down");
    }
    this.sent.push(m);
    return { id: `e${this.sent.length}` };
  }
}
class RecordingSms implements SmsProvider {
  sent: { to: string; body: string }[] = [];
  async send(to: string, body: string) {
    this.sent.push({ to, body });
    return { id: `s${this.sent.length}` };
  }
}

const prisma = new PrismaClient();
const settings = { ...DEFAULT_SETTINGS };
const today = todayIn(settings.timezone);
const suffix = String(Date.now()).slice(-7);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const email = new RecordingEmail();
const sms = new RecordingSms();

let admin: Actor;
let manager: Actor;
let staff: Actor;
let customer: Actor;
let quietCustomer: Actor;
let suspendedCustomer: Actor;
let hallId = "";
const userIds: string[] = [];
const hallIds: string[] = [];
let n = 0;

async function mkUser(
  role: Actor["role"],
  opts: { phone?: boolean; prefs?: object; status?: "ACTIVE" | "SUSPENDED" } = {},
): Promise<Actor> {
  const i = n++;
  const u = await prisma.user.create({
    data: {
      name: `Notif test ${role} ${i}`,
      email: `ntf-${role.toLowerCase()}-${i}-${suffix}@munasaba.test`,
      phone: opts.phone ? `+9665${suffix}${String(i).padStart(2, "0")}` : null,
      role,
      status: opts.status ?? "ACTIVE",
      notificationPrefs: opts.prefs ?? {},
    },
  });
  userIds.push(u.id);
  return { id: u.id, role: u.role, status: u.status };
}

const outbox = (userId: string, type?: string) =>
  prisma.notification.findMany({
    where: { userId, ...(type ? { type } : {}) },
    orderBy: { createdAt: "asc" },
  });

const channelsOf = async (userId: string, type: string) =>
  (await outbox(userId, type)).map((r) => r.channel).sort();

const request = (c: Actor, date: string, now?: Date) =>
  createBooking(c, { hallId, date, period: "EVENING", guests: 100 }, settings, now);

async function pay(c: Actor, bookingId: string, now?: Date) {
  const { paymentId } = await startDepositPayment(c, bookingId, settings, now);
  await completeDepositPayment(paymentId, "SUCCEEDED", settings, now);
}

beforeAll(async () => {
  setPaymentProviderForTests(new MockPaymentProvider());
  setEmailProviderForTests(email);
  setSmsProviderForTests(sms);
  admin = await mkUser("ADMIN");
  manager = await mkUser("HALL_MANAGER", { phone: true });
  staff = await mkUser("HALL_STAFF", { phone: true });
  customer = await mkUser("CUSTOMER", { phone: true });
  quietCustomer = await mkUser("CUSTOMER", { phone: true, prefs: { email: false, sms: false } });
  suspendedCustomer = await mkUser("CUSTOMER", { status: "SUSPENDED" });
  const h = await prisma.hall.create({
    data: {
      managerId: manager.id,
      name: "قاعة اختبار الإشعارات",
      slug: `ntf-${suffix}`,
      city: "الرياض",
      area: "الملقا",
      capacityMin: 50,
      capacityMax: 300,
      type: "MIXED",
      description: "قاعة وهمية لاختبارات الإشعارات.",
      status: "APPROVED",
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
  hallId = h.id;
  hallIds.push(h.id);
  await prisma.hallStaff.create({ data: { hallId, userId: staff.id } });
});

afterAll(async () => {
  setEmailProviderForTests(null);
  setSmsProviderForTests(null);
  setPaymentProviderForTests(null);
  const ids = (
    await prisma.booking.findMany({ where: { hallId: { in: hallIds } }, select: { id: true } })
  ).map((b) => b.id);
  await purgeTestAuditRows(prisma, {
    OR: [{ entityId: { in: [...ids, ...hallIds, ...userIds] } }, { actorId: { in: userIds } }],
  });
  await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
  await prisma.transaction.deleteMany({ where: { bookingId: { in: ids } } });
  await prisma.calendarSlot.deleteMany({ where: { hallId: { in: hallIds } } });
  await prisma.booking.deleteMany({ where: { hallId: { in: hallIds } } });
  await prisma.hallStaff.deleteMany({ where: { hallId: { in: hallIds } } });
  await prisma.hall.deleteMany({ where: { id: { in: hallIds } } });
  await prisma.user.deleteMany({ where: { id: { in: userIds } } });
  await prisma.$disconnect();
});

describe("notify (SPEC §5.3, C-16)", () => {
  it("writes in-app always, and email / SMS per preferences, event type and contact details", async () => {
    await notify(prisma, {
      userIds: [customer.id, quietCustomer.id, admin.id],
      type: "BOOKING_CONFIRMED",
      title: "t",
      body: "b",
    });
    expect(await channelsOf(customer.id, "BOOKING_CONFIRMED")).toEqual(["EMAIL", "IN_APP", "SMS"]);
    // Opted out of email and SMS: the bell only.
    expect(await channelsOf(quietCustomer.id, "BOOKING_CONFIRMED")).toEqual(["IN_APP"]);
    // No phone on the account: no SMS.
    expect(await channelsOf(admin.id, "BOOKING_CONFIRMED")).toEqual(["EMAIL", "IN_APP"]);

    // A non-urgent event never goes by SMS.
    await notify(prisma, {
      userIds: [customer.id],
      type: "DEPOSIT_RECEIVED",
      title: "t",
      body: "b",
    });
    expect(await channelsOf(customer.id, "DEPOSIT_RECEIVED")).toEqual(["EMAIL", "IN_APP"]);

    const inApp = (await outbox(customer.id, "BOOKING_CONFIRMED")).find(
      (r) => r.channel === "IN_APP",
    )!;
    expect(inApp.sentAt).not.toBeNull();
  });

  it("sends a keyed reminder once only", async () => {
    const input = {
      userIds: [customer.id],
      type: "EVENT_REMINDER",
      title: "t",
      body: "b",
      dedupeKey: `k-${suffix}`,
    };
    expect(await notify(prisma, input)).toBe(1);
    expect(await notify(prisma, input)).toBe(0);
    expect(await channelsOf(customer.id, "EVENT_REMINDER")).toEqual(["EMAIL", "IN_APP", "SMS"]);
  });
});

describe("outbox dispatch", () => {
  it("sends each pending email and SMS once, with the rendered content", async () => {
    const before = { e: email.sent.length, s: sms.sent.length };
    await dispatchPendingNotifications({ limit: 1000 });
    const rows = await prisma.notification.findMany({
      where: { userId: { in: [customer.id, admin.id] }, channel: { not: "IN_APP" } },
    });
    expect(rows.every((r) => r.sentAt !== null && r.attempts === 1)).toBe(true);
    const mine = email.sent.slice(before.e).filter((m) => m.to.endsWith(`${suffix}@munasaba.test`));
    expect(mine.length).toBe(rows.filter((r) => r.channel === "EMAIL").length);
    expect(mine[0]!.html).toContain('dir="rtl"');
    expect(sms.sent.slice(before.s).some((m) => m.body.startsWith("مناسبة: "))).toBe(true);

    // Nothing left: a second run sends nothing more for these users.
    const again = email.sent.length;
    await dispatchPendingNotifications({ limit: 1000 });
    expect(email.sent.slice(again).filter((m) => m.to.endsWith(`${suffix}@munasaba.test`))).toEqual(
      [],
    );
  });

  it("retries a failed send with back-off, then gives up", async () => {
    // quietCustomer opted out: switch email on to test the retries.
    await updatePreferences(quietCustomer.id, { email: true, sms: false });
    await notify(prisma, {
      userIds: [quietCustomer.id],
      type: "RETRY_TEST",
      title: "t",
      body: "b",
    });
    const row = () =>
      prisma.notification.findFirstOrThrow({
        where: { userId: quietCustomer.id, type: "RETRY_TEST", channel: "EMAIL" },
      });
    let now = new Date();
    email.failNext = 100;
    await dispatchPendingNotifications({ now, limit: 1000 });
    let r = await row();
    expect(r).toMatchObject({
      attempts: 1,
      sentAt: null,
      failedAt: null,
      lastError: "provider down",
    });
    expect(r.nextAttemptAt.getTime() - now.getTime()).toBe(60_000);

    // Not due yet: untouched.
    await dispatchPendingNotifications({ now, limit: 1000 });
    expect((await row()).attempts).toBe(1);

    for (let i = 0; i < 4; i++) {
      now = new Date((await row()).nextAttemptAt.getTime() + 1);
      await dispatchPendingNotifications({ now, limit: 1000 });
    }
    r = await row();
    expect(r.attempts).toBe(5);
    expect(r.failedAt).not.toBeNull();
    expect(r.sentAt).toBeNull();
    email.failNext = 0;
  });

  it("never sends a row twice when two runs overlap", async () => {
    for (let i = 0; i < 6; i++)
      await notify(prisma, {
        userIds: [admin.id],
        type: `RACE_${i}`,
        title: `race ${i}`,
        body: "b",
      });
    email.delayMs = 30;
    const before = email.sent.length;
    await Promise.all([
      dispatchPendingNotifications({ limit: 1000 }),
      dispatchPendingNotifications({ limit: 1000 }),
      dispatchPendingNotifications({ limit: 1000 }),
    ]);
    email.delayMs = 0;
    const raced = email.sent.slice(before).filter((m) => m.subject.startsWith("race "));
    expect(raced.length).toBe(6);
    expect(new Set(raced.map((m) => m.subject)).size).toBe(6);
  });
});

describe("booking events reach the right people", () => {
  it("staff get the new request and the cancellation (without money), not deposits", async () => {
    const b = await request(customer, addDays(today, 40));
    expect(await channelsOf(customer.id, "BOOKING_CREATED")).toContain("SMS");
    expect((await outbox(manager.id, "BOOKING_REQUESTED")).length).toBeGreaterThan(0);
    expect((await outbox(staff.id, "BOOKING_REQUESTED")).length).toBeGreaterThan(0);
    const href = ((await outbox(manager.id, "BOOKING_REQUESTED"))[0]!.payload as { href: string })
      .href;
    expect(href).toBe(`/hall-dashboard/bookings/${b.code}`);

    await pay(customer, b.id);
    expect((await outbox(manager.id, "CONFIRM_REQUEST")).length).toBeGreaterThan(0);
    expect(await outbox(staff.id, "CONFIRM_REQUEST")).toEqual([]);
    expect(await outbox(staff.id, "DEPOSIT_RECEIVED")).toEqual([]);

    await cancelBooking(customer, b.id, settings);
    const staffCancel = (await outbox(staff.id, "BOOKING_CANCELLED")).find(
      (r) => r.channel === "IN_APP",
    )!;
    const managerCancel = (await outbox(manager.id, "BOOKING_CANCELLED")).find(
      (r) => r.channel === "IN_APP",
    )!;
    expect(managerCancel.body).toMatch(/المبلغ المسترد/);
    expect(staffCancel.body).not.toMatch(/المبلغ المسترد/);
  });
});

describe("scheduled reminders (S-04)", () => {
  const keyRows = (userId: string, type: string) =>
    prisma.notification.findMany({
      where: { userId, type, channel: "IN_APP" },
      orderBy: { createdAt: "asc" },
    });
  const mineFor = async (userId: string, type: string, bookingId: string) =>
    (await keyRows(userId, type)).filter(
      (r) => (r.payload as { bookingId?: string }).bookingId === bookingId,
    );

  it("reminds the customer to pay 6h before the deadline, once", async () => {
    const t0 = new Date();
    const b = await request(customer, addDays(today, 45), t0);
    await runReminders(settings, new Date(t0.getTime() + 17 * HOUR));
    expect(await mineFor(customer.id, "PAYMENT_DUE_SOON", b.id)).toEqual([]);
    await runReminders(settings, new Date(t0.getTime() + 19 * HOUR));
    await runReminders(settings, new Date(t0.getTime() + 20 * HOUR));
    const rows = await mineFor(customer.id, "PAYMENT_DUE_SOON", b.id);
    expect(rows.length).toBe(1);
    expect(rows[0]!.body).toContain(b.code);
  });

  it("reminds the hall to confirm at 24h and 6h left", async () => {
    const t0 = new Date();
    const b = await request(customer, addDays(today, 46), t0);
    await pay(customer, b.id, t0);
    await runReminders(settings, new Date(t0.getTime() + 23 * HOUR));
    expect(await mineFor(manager.id, "CONFIRM_DUE_SOON", b.id)).toEqual([]);
    await runReminders(settings, new Date(t0.getTime() + 25 * HOUR));
    await runReminders(settings, new Date(t0.getTime() + 26 * HOUR));
    expect((await mineFor(manager.id, "CONFIRM_DUE_SOON", b.id)).length).toBe(1);
    await runReminders(settings, new Date(t0.getTime() + 43 * HOUR));
    expect((await mineFor(manager.id, "CONFIRM_DUE_SOON", b.id)).length).toBe(2);
    expect(await mineFor(staff.id, "CONFIRM_DUE_SOON", b.id)).toEqual([]);
  });

  it("reminds of the event (customer 7 and 1 days, hall 1 day) and the balance", async () => {
    const t0 = new Date();
    const b = await request(customer, addDays(today, 7), t0);
    await pay(customer, b.id, t0);
    await confirmBooking(manager, b.id, settings);

    await runReminders(settings, t0);
    await runReminders(settings, t0);
    expect((await mineFor(customer.id, "EVENT_REMINDER", b.id)).length).toBe(1);
    expect(await mineFor(manager.id, "EVENT_REMINDER", b.id)).toEqual([]);
    expect(await mineFor(customer.id, "BALANCE_DUE", b.id)).toEqual([]);

    const dayBefore = new Date(t0.getTime() + 6 * DAY);
    await runReminders(settings, dayBefore);
    await runReminders(settings, dayBefore);
    const customerRows = await mineFor(customer.id, "EVENT_REMINDER", b.id);
    expect(customerRows.length).toBe(2);
    expect(customerRows[1]!.body).toContain("غدًا");
    expect((await mineFor(manager.id, "EVENT_REMINDER", b.id)).length).toBe(1);
    expect((await mineFor(staff.id, "EVENT_REMINDER", b.id)).length).toBe(1);
    // Balance not recorded as paid: customer and manager once each; staff never.
    expect((await mineFor(customer.id, "BALANCE_DUE", b.id)).length).toBe(1);
    expect((await mineFor(manager.id, "BALANCE_DUE", b.id)).length).toBe(1);
    expect(await mineFor(staff.id, "BALANCE_DUE", b.id)).toEqual([]);
  });

  it("uses the admin's thresholds from settings", async () => {
    const t0 = new Date();
    const b = await request(customer, addDays(today, 47), t0);
    const custom = {
      ...settings,
      notificationReminders: { ...settings.notificationReminders, paymentHoursBefore: [] },
    };
    await runReminders(custom, new Date(t0.getTime() + 23 * HOUR));
    expect(await mineFor(customer.id, "PAYMENT_DUE_SOON", b.id)).toEqual([]);
  });
});

describe("announcements (A-11)", () => {
  it("only an admin sends; it reaches the chosen active group, in-app plus the ticked channels", async () => {
    await expect(
      sendAnnouncement(manager, { audience: "ALL", title: "عنوان", body: "نص التعميم للتجربة." }),
    ).rejects.toSatisfy((e) => e instanceof AdminError && e.code === "forbidden");

    const title = `تعميم ${suffix}`;
    const { recipients } = await sendAnnouncement(admin, {
      audience: "CUSTOMERS",
      title,
      body: "عروض خاصة على حجوزات الشتاء.",
      email: true,
      sms: false,
    });
    expect(recipients).toBeGreaterThan(0);
    const got = async (id: string) =>
      (await prisma.notification.findMany({ where: { userId: id, title } }))
        .map((r) => r.channel)
        .sort();
    expect(await got(customer.id)).toEqual(["EMAIL", "IN_APP"]);
    expect(await got(manager.id)).toEqual([]);
    expect(await got(staff.id)).toEqual([]);
    expect(await got(suspendedCustomer.id)).toEqual([]);

    const log = await prisma.auditLog.findFirst({
      where: { action: "ANNOUNCEMENT_SENT", actorId: admin.id },
      orderBy: { createdAt: "desc" },
    });
    expect(log?.after).toMatchObject({
      audience: "CUSTOMERS",
      recipients,
      email: true,
      sms: false,
    });
    expect((await listAnnouncements(admin)).some((a) => a.title === title)).toBe(true);
  });
});

describe("the bell", () => {
  it("each user reads and marks only their own notifications", async () => {
    const [note] = await prisma.notification.findMany({
      where: { userId: customer.id, channel: "IN_APP", readAt: null },
      take: 1,
    });
    expect(await unreadCount(customer.id)).toBeGreaterThan(0);
    // Someone else cannot open (or mark) it.
    expect(await openNotification(manager.id, note!.id)).toBeNull();
    expect(
      (await prisma.notification.findUniqueOrThrow({ where: { id: note!.id } })).readAt,
    ).toBeNull();

    await openNotification(customer.id, note!.id);
    expect(
      (await prisma.notification.findUniqueOrThrow({ where: { id: note!.id } })).readAt,
    ).not.toBeNull();

    const inbox = await listInbox(customer.id);
    expect(inbox.items.every((i) => i.href === null || i.href.startsWith("/"))).toBe(true);

    await markAllRead(customer.id);
    expect(await unreadCount(customer.id)).toBe(0);
    expect(await unreadCount(manager.id)).toBeGreaterThan(0);
  });

  it("saves channel preferences, validated", async () => {
    expect(await updatePreferences(customer.id, { email: false, sms: true })).toBeNull();
    const u = await prisma.user.findUniqueOrThrow({ where: { id: customer.id } });
    expect(u.notificationPrefs).toEqual({ email: false, sms: true });
  });
});
