/**
 * Phase 9 security review: every server action and protected route handler
 * is called as every kind of caller (signed out, customer, hall manager,
 * hall staff, admin, suspended, closed account), and must refuse each one
 * the matrix below does not allow BEFORE doing anything. A new server action
 * without a row here fails the "every action is listed" test.
 * Run with: npm run test:db
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { PrismaClient, type Role, type UserStatus } from "@prisma/client";
import { purgeTestAuditRows } from "./audit-cleanup";

// ─── Request context stand-ins ─────────────────────────────────────────────
const session: { userId: string | null } = { userId: null };

vi.mock("@/server/auth/index", () => ({
  auth: async () => (session.userId ? { user: { id: session.userId } } : null),
  signIn: vi.fn(),
  signOut: vi.fn(),
  handlers: {},
}));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  forbidden: () => {
    throw new Error("FORBIDDEN");
  },
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-forwarded-for": "198.51.100.9" }),
  cookies: async () => ({ get: () => undefined, set: vi.fn(), delete: vi.fn() }),
}));

import * as adminActions from "@/server/admin/actions";
import * as authActions from "@/server/auth/actions";
import * as bookingActions from "@/server/bookings/actions";
import * as engagementActions from "@/server/engagement/actions";
import * as dashboardActions from "@/server/hall-dashboard/actions";
import * as hallActions from "@/server/halls/actions";
import * as notificationActions from "@/server/notifications/actions";
import * as privacyActions from "@/server/privacy/actions";
import { GET as hallDocument } from "@/app/api/hall-documents/[id]/route";
import { GET as receipt } from "@/app/api/receipts/[id]/route";
import { GET as adminReportExport } from "@/app/admin/reports/export/route";
import { GET as hallReportExport } from "@/app/hall-dashboard/reports/export/route";
import { GET as myDataExport } from "@/app/api/me/export/route";
import { GET as cronBookings, POST as cronBookingsPost } from "@/app/api/cron/bookings/route";
import { POST as cronNotifications } from "@/app/api/cron/notifications/route";
import { NextRequest } from "next/server";

const prisma = new PrismaClient();
const suffix = String(Date.now()).slice(-7);

type Caller =
  | "anonymous"
  | "CUSTOMER"
  | "HALL_MANAGER"
  | "HALL_STAFF"
  | "ADMIN"
  | "SUSPENDED_CUSTOMER"
  | "DELETED_CUSTOMER";
const SIGNED_IN: Exclude<Caller, "anonymous">[] = [
  "CUSTOMER",
  "HALL_MANAGER",
  "HALL_STAFF",
  "ADMIN",
  "SUSPENDED_CUSTOMER",
  "DELETED_CUSTOMER",
];
const ROLES: Role[] = ["CUSTOMER", "HALL_MANAGER", "HALL_STAFF", "ADMIN"];
const userIds: Partial<Record<Caller, string>> = {};

beforeAll(async () => {
  const make = async (caller: Caller, role: Role, status: UserStatus) => {
    const u = await prisma.user.create({
      data: {
        name: `صلاحيات ${caller}`,
        email: `authz-${caller.toLowerCase()}-${suffix}@munasaba.test`,
        role,
        status,
      },
    });
    userIds[caller] = u.id;
  };
  for (const role of ROLES) await make(role, role, "ACTIVE");
  await make("SUSPENDED_CUSTOMER", "CUSTOMER", "SUSPENDED");
  await make("DELETED_CUSTOMER", "CUSTOMER", "DELETED");
});

afterAll(async () => {
  const ids = Object.values(userIds);
  await purgeTestAuditRows(prisma, { actorId: { in: ids } });
  await prisma.notification.deleteMany({ where: { userId: { in: ids } } });
  await prisma.user.deleteMany({ where: { id: { in: ids } } });
  await prisma.rateLimit.deleteMany({ where: { key: { contains: "198.51.100.9" } } });
  await prisma.$disconnect();
});

function signInAs(caller: Caller) {
  session.userId = caller === "anonymous" ? null : userIds[caller]!;
}

/** Calls the action and returns how it ended: a guard error, or "passed" the guard. */
async function outcome(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
    return "passed";
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg === "FORBIDDEN" || msg.startsWith("REDIRECT:/sign-in")) return msg;
    return "passed"; // past the role guard; failed later (bad input, missing row…)
  }
}

// ─── The matrix ────────────────────────────────────────────────────────────
type Allowed = readonly Role[] | "ANY_SIGNED_IN" | "PUBLIC";
const C = ["CUSTOMER"] as const;
const M = ["HALL_MANAGER"] as const;
const A = ["ADMIN"] as const;

const ACTIONS: Record<
  string,
  { module: Record<string, unknown>; allowed: Record<string, Allowed> }
> = {
  admin: {
    module: adminActions,
    allowed: {
      reviewReceiptAction: A,
      releasePayoutAction: A,
      completeRefundAction: A,
      issueRefundAction: A,
      adminCancelBookingAction: A,
      setUserStatusAction: A,
      resolveDisputeAction: A,
      updateSettingsAction: A,
      setHallFeaturedAction: A,
      reviewPayoutAccountAction: A,
      sendAnnouncementAction: A,
    },
  },
  auth: {
    module: authActions,
    allowed: {
      signInWithPasswordAction: "PUBLIC",
      requestOtpAction: "PUBLIC",
      signInWithOtpAction: "PUBLIC",
      registerCustomerWithEmailAction: "PUBLIC",
      registerHallManagerAction: "PUBLIC",
      signOutAction: "PUBLIC",
      updateProfileNameAction: "ANY_SIGNED_IN",
    },
  },
  bookings: {
    module: bookingActions,
    allowed: {
      createBookingAction: C,
      payDepositAction: C,
      cancelBookingAction: ["CUSTOMER", "HALL_MANAGER", "ADMIN"],
      mockCheckoutAction: C,
      confirmBookingAction: M,
      rejectBookingAction: M,
      uploadBankReceiptAction: C,
      openDisputeAction: ["CUSTOMER", "HALL_MANAGER"],
    },
  },
  engagement: {
    module: engagementActions,
    allowed: {
      submitReviewAction: C,
      replyToReviewAction: M,
      flagReviewAction: M,
      moderateReviewAction: A,
      moderatePhotoAction: A,
      setFavouriteAction: C,
      sendMessageAction: ["CUSTOMER", "HALL_MANAGER", "HALL_STAFF"],
      requestRescheduleAction: C,
      decideRescheduleAction: M,
      withdrawRescheduleAction: C,
    },
  },
  hallDashboard: {
    module: dashboardActions,
    allowed: {
      blockSlotAction: ["HALL_MANAGER", "HALL_STAFF"],
      unblockSlotAction: ["HALL_MANAGER", "HALL_STAFF"],
      savePackageAction: M,
      saveServiceAction: M,
      setCatalogItemActiveAction: M,
      inviteStaffAction: M,
      updateStaffLinkAction: M,
      removeStaffLinkAction: M,
      recordBalanceAction: M,
      setPayoutAccountAction: M,
    },
  },
  halls: {
    module: hallActions,
    allowed: {
      createHallDraftAction: M,
      updateHallStepAction: M,
      saveHallPricesAction: M,
      uploadHallPhotoAction: M,
      removeHallPhotoAction: M,
      moveHallPhotoAction: M,
      uploadHallDocumentAction: M,
      removeHallDocumentAction: M,
      submitHallAction: M,
      decideHallAction: A,
      decidePendingChangesAction: A,
    },
  },
  notifications: {
    module: notificationActions,
    allowed: { markAllReadAction: "ANY_SIGNED_IN", updateNotificationPrefsAction: "ANY_SIGNED_IN" },
  },
  privacy: {
    module: privacyActions,
    allowed: { deleteMyAccountAction: "ANY_SIGNED_IN" },
  },
};

/** Harmless arguments: invalid ids and empty forms, so an allowed call changes nothing. */
function junkArgs(name: string): unknown[] {
  if (name === "submitReviewAction") return [new FormData()];
  if (name === "updateSettingsAction") return ["nope", {}];
  if (name === "updateHallStepAction" || name === "saveHallPricesAction") return ["nope", {}];
  if (name === "uploadHallPhotoAction" || name === "uploadHallDocumentAction")
    return ["nope", new FormData()];
  if (name === "uploadBankReceiptAction") return ["nope", new FormData()];
  if (name === "removeHallPhotoAction" || name === "removeHallDocumentAction")
    return ["nope", "nope"];
  if (name === "deleteMyAccountAction") return ["not the phrase"];
  return [{ id: "nope" }];
}

function expectedFor(allowed: Allowed, caller: Caller): "passed" | "denied" {
  if (allowed === "PUBLIC") return "passed";
  if (caller === "anonymous") return "denied";
  if (caller === "SUSPENDED_CUSTOMER" || caller === "DELETED_CUSTOMER") return "denied";
  if (allowed === "ANY_SIGNED_IN") return "passed";
  return allowed.includes(caller as Role) ? "passed" : "denied";
}

describe("every exported server action is in the authorization matrix", () => {
  for (const [group, { module, allowed }] of Object.entries(ACTIONS)) {
    it(`${group}`, () => {
      const exported = Object.entries(module)
        .filter(([, v]) => typeof v === "function")
        .map(([k]) => k)
        .sort();
      expect(exported).toEqual(Object.keys(allowed).sort());
    });
  }
});

const SKIP_CALL = new Set(["signInWithPasswordAction", "signInWithOtpAction", "requestOtpAction"]);
const SKIP_REGISTER = new Set(["registerCustomerWithEmailAction", "registerHallManagerAction"]);

describe("server actions refuse callers outside the matrix", () => {
  for (const [group, { module, allowed }] of Object.entries(ACTIONS)) {
    for (const [name, rule] of Object.entries(allowed)) {
      if (rule === "PUBLIC" || SKIP_CALL.has(name) || SKIP_REGISTER.has(name)) continue;
      it(`${group}.${name}`, async () => {
        const fn = module[name] as (...args: unknown[]) => Promise<unknown>;
        for (const caller of ["anonymous", ...SIGNED_IN] as Caller[]) {
          signInAs(caller);
          const got = await outcome(() => fn(...junkArgs(name)));
          const expected = expectedFor(rule, caller);
          const ok = expected === "passed" ? got === "passed" : got !== "passed";
          expect(ok, `${name} as ${caller}: expected ${expected}, got ${got}`).toBe(true);
          if (caller === "anonymous" && expected === "denied")
            expect(got, `${name} sends signed-out users to sign in`).toMatch(/^REDIRECT:\/sign-in/);
        }
      });
    }
  }
});

// ─── Route handlers ────────────────────────────────────────────────────────
const params = <T>(p: T) => ({ params: Promise.resolve(p) });

describe("protected route handlers", () => {
  it("private hall documents and bank receipts: 401 signed out, 404 to anyone without rights", async () => {
    for (const caller of ["anonymous", ...SIGNED_IN] as Caller[]) {
      signInAs(caller);
      const doc = await hallDocument(new Request("http://x"), params({ id: "nope" }));
      const rec = await receipt(new Request("http://x"), params({ id: "nope" }));
      expect([401, 404]).toContain(doc.status);
      expect([401, 404]).toContain(rec.status);
      if (caller === "anonymous") expect([doc.status, rec.status]).toEqual([401, 401]);
    }
  });

  it("report exports: admin report for admins only, hall report for managers only", async () => {
    for (const caller of ["anonymous", ...SIGNED_IN] as Caller[]) {
      signInAs(caller);
      const a = await adminReportExport(new NextRequest("http://x/admin/reports/export"));
      const h = await hallReportExport(new NextRequest("http://x/hall-dashboard/reports/export"));
      const anon = caller === "anonymous";
      if (caller === "ADMIN") expect(a.status).toBe(200);
      else expect(a.status).toBe(anon ? 401 : 403);
      if (caller === "HALL_MANAGER") expect(h.status).toBe(200);
      else expect(h.status).toBe(anon ? 401 : 403);
    }
  });

  it("personal data export: only an active signed-in user, and only their own data", async () => {
    for (const caller of ["anonymous", ...SIGNED_IN] as Caller[]) {
      signInAs(caller);
      const res = await myDataExport();
      const active = !["anonymous", "SUSPENDED_CUSTOMER", "DELETED_CUSTOMER"].includes(caller);
      expect(res.status).toBe(active ? 200 : 401);
      if (active) {
        const body = await res.json();
        expect(body.user.id).toBe(userIds[caller]);
      }
    }
  });

  it("cron jobs need the bearer secret, by GET or POST", async () => {
    const prev = process.env.CRON_SECRET;
    process.env.CRON_SECRET = "test-cron-secret-123";
    try {
      const call = (h: (r: Request) => Promise<Response>, auth?: string, method = "POST") =>
        h(new Request("http://x", { method, headers: auth ? { authorization: auth } : {} }));
      expect((await call(cronBookingsPost)).status).toBe(401);
      expect((await call(cronBookingsPost, "Bearer wrong-secret-12345")).status).toBe(401);
      expect((await call(cronNotifications, "Bearer nope")).status).toBe(401);
      expect((await call(cronBookings, "Bearer test-cron-secret-123", "GET")).status).toBe(200);
      expect((await call(cronNotifications, "Bearer test-cron-secret-123")).status).toBe(200);
    } finally {
      process.env.CRON_SECRET = prev;
    }
  });
});
