import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { fmt, t } from "@/lib/i18n";
import { formatMoney } from "@/lib/format";
import { maskIban } from "@/lib/admin/iban";
import { maxExtraRefund, settlementFor } from "@/lib/admin/settlement";
import { bookingFinance, type FinanceTxn } from "@/lib/hall-dashboard/finance";
import {
  adminCancelSchema,
  completeRefundSchema,
  issueRefundSchema,
  releasePayoutSchema,
} from "@/lib/validation/admin";
import { writeAudit } from "@/server/audit";
import { notify } from "@/server/notifications/notify";
import {
  BookingError,
  cancelBooking,
  lockBooking,
  refundDeposit,
  type BookingSettings,
  type Tx,
} from "@/server/bookings/service";
import type { Settings } from "@/server/settings/defaults";
import { AdminError, assertAdmin, parseOrThrow, type AdminActor } from "./errors";

/**
 * A-03 / A-04 / A-05: the platform's money. Deposits are held by the
 * platform; the admin releases each booking's commission and the hall's
 * payout (SPEC §4.4, DECISIONS X-17), sends refunds that have to go back by
 * bank transfer, and may refund more than the policy (goodwill, disputes)
 * out of what the platform still holds. Every movement is a Transaction and
 * every action an AuditLog row.
 */
type Timing = Pick<Settings, "payoutTiming">;

const financeSelect = {
  id: true,
  code: true,
  date: true,
  period: true,
  status: true,
  total: true,
  depositAmount: true,
  balanceAmount: true,
  balancePaidAt: true,
  commissionPercent: true,
  currency: true,
  hall: {
    select: { id: true, name: true, iban: true, payoutAccountName: true, managerId: true },
  },
  transactions: { select: { type: true, status: true, amount: true } },
  disputes: { where: { status: "OPEN" }, select: { id: true } },
} satisfies Prisma.BookingSelect;

type FinanceRowInput = Prisma.BookingGetPayload<{ select: typeof financeSelect }>;

function toRow(b: FinanceRowInput, settings: Timing) {
  const { transactions, disputes, ...rest } = b;
  const finance = bookingFinance(b, transactions as FinanceTxn[], settings.payoutTiming);
  const disputeOpen = disputes.length > 0;
  return {
    ...rest,
    hall: {
      id: b.hall.id,
      name: b.hall.name,
      payoutAccountName: b.hall.payoutAccountName,
      ibanMasked: b.hall.iban ? maskIban(b.hall.iban) : null,
      hasPayoutAccount: !!b.hall.iban,
    },
    finance,
    disputeOpen,
    settlement: settlementFor(finance, { disputeOpen }),
  };
}

export type SettlementFilter = "DUE" | "BLOCKED" | "UPCOMING" | "RELEASED";
export const SETTLEMENT_FILTERS: SettlementFilter[] = ["DUE", "BLOCKED", "UPCOMING", "RELEASED"];

/** A-04: bookings whose deposit the platform holds, by where their settlement stands. */
export async function listSettlements(
  actor: AdminActor,
  filter: { status: SettlementFilter; hallId?: string },
  settings: Timing,
) {
  assertAdmin(actor);
  const where: Prisma.BookingWhereInput = {
    transactions: { some: { type: "DEPOSIT", status: "SUCCEEDED" } },
  };
  if (filter.hallId) where.hallId = filter.hallId;
  const bookings = await prisma.booking.findMany({
    where,
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    take: 1000,
    select: financeSelect,
  });
  const rows = bookings.map((b) => toRow(b, settings));
  const counts = { DUE: 0, BLOCKED: 0, UPCOMING: 0, RELEASED: 0 };
  const bucket = (r: (typeof rows)[number]): SettlementFilter | null => {
    if (r.settlement.releasable) return "DUE";
    if (r.settlement.reason === "refundPending" || r.settlement.reason === "disputeOpen")
      return "BLOCKED";
    if (r.settlement.reason === "notDue") return "UPCOMING";
    if (r.finance.payoutReceived > 0 || r.finance.commissionTaken > 0) return "RELEASED";
    return null;
  };
  const withBucket = rows.map((r) => ({ ...r, bucket: bucket(r) }));
  for (const r of withBucket) if (r.bucket) counts[r.bucket]++;
  const list = withBucket.filter((r) => r.bucket === filter.status);
  const dueTotal = withBucket
    .filter((r) => r.bucket === "DUE")
    .reduce((s, r) => s + r.settlement.payout, 0);
  return { rows: list, counts, dueTotal };
}

export type SettlementRow = Awaited<ReturnType<typeof listSettlements>>["rows"][number];

/**
 * A-04: releases one booking's settlement: a COMMISSION row (platform share)
 * and a PAYOUT row (hall share, sent by bank transfer to the hall's account).
 * Re-computed under a row lock, so it can never be paid twice (also guarded
 * by unique indexes in SQL).
 */
export async function releasePayout(
  actor: AdminActor,
  input: unknown,
  settings: BookingSettings & Timing,
) {
  assertAdmin(actor);
  const { bookingId, reference } = parseOrThrow(releasePayoutSchema, input);
  return prisma.$transaction(async (tx) => {
    await lockBooking(tx, bookingId);
    const b = await tx.booking.findUniqueOrThrow({
      where: { id: bookingId },
      select: financeSelect,
    });
    const row = toRow(b, settings);
    const s = row.settlement;
    if (!s.releasable) throw new AdminError(s.reason);

    const common = {
      bookingId: b.id,
      hallId: b.hall.id,
      currency: b.currency,
      method: "BANK_TRANSFER" as const,
      status: "SUCCEEDED" as const,
      gatewayRef: reference || null,
      createdById: actor.id,
    };
    const commission =
      s.commission > 0
        ? await tx.transaction.create({
            data: { ...common, type: "COMMISSION", amount: s.commission },
          })
        : null;
    const payout =
      s.payout > 0
        ? await tx.transaction.create({ data: { ...common, type: "PAYOUT", amount: s.payout } })
        : null;
    await writeAudit(tx, {
      actorId: actor.id,
      action: "PAYOUT_RELEASED",
      entityType: "Booking",
      entityId: b.id,
      before: {
        retained: row.finance.retained,
        payoutReceived: row.finance.payoutReceived,
        commissionTaken: row.finance.commissionTaken,
      },
      after: {
        payout: s.payout,
        payoutTransactionId: payout?.id ?? null,
        commission: s.commission,
        commissionTransactionId: commission?.id ?? null,
        reference,
        account: b.hall.iban ? maskIban(b.hall.iban) : null,
      },
    });
    if (s.payout > 0)
      await notify(tx, {
        userIds: [b.hall.managerId],
        type: "PAYOUT_RELEASED",
        title: t.notifications.payoutReleasedTitle,
        body: fmt(t.notifications.payoutReleasedBody, {
          code: b.code,
          hall: b.hall.name,
          amount: formatMoney(s.payout, b.currency, settings.digits),
        }),
        payload: { bookingId: b.id, href: "/hall-dashboard/finances" },
      });
    return { payout: s.payout, commission: s.commission };
  });
}

// ─── Refunds (A-05) ───────────────────────────────────────────────────────

export function listRefunds(status: "PENDING" | "SUCCEEDED") {
  return prisma.transaction.findMany({
    where: { type: "REFUND", status },
    orderBy: { createdAt: status === "PENDING" ? "asc" : "desc" },
    take: 300,
    select: {
      id: true,
      amount: true,
      currency: true,
      method: true,
      status: true,
      gatewayRef: true,
      createdAt: true,
      updatedAt: true,
      booking: {
        select: {
          id: true,
          code: true,
          status: true,
          customer: { select: { name: true, email: true, phone: true } },
          hall: { select: { name: true } },
        },
      },
    },
  });
}

/**
 * A-05: the admin has sent a queued refund (bank-transfer deposit) back to
 * the customer. Only the status changes; the bank reference goes to the audit log.
 */
export async function completeBankRefund(
  actor: AdminActor,
  input: unknown,
  settings: Pick<Settings, "digits">,
) {
  assertAdmin(actor);
  const { transactionId, reference } = parseOrThrow(completeRefundSchema, input);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Transaction" WHERE id = ${transactionId} FOR UPDATE`;
    const refund = await tx.transaction.findUnique({
      where: { id: transactionId },
      include: { booking: { select: { id: true, code: true, customerId: true } } },
    });
    if (!refund || refund.type !== "REFUND" || !refund.booking) throw new AdminError("notFound");
    if (refund.status !== "PENDING") throw new AdminError("refundAlreadySent");
    await tx.transaction.update({ where: { id: refund.id }, data: { status: "SUCCEEDED" } });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "REFUND_SENT",
      entityType: "Booking",
      entityId: refund.booking.id,
      before: { transactionId: refund.id, status: "PENDING" },
      after: { transactionId: refund.id, status: "SUCCEEDED", amount: refund.amount, reference },
    });
    await notify(tx, {
      userIds: [refund.booking.customerId],
      type: "REFUND_SENT",
      title: t.notifications.refundSentTitle,
      body: fmt(t.notifications.refundSentBody, {
        code: refund.booking.code,
        amount: formatMoney(refund.amount, refund.currency, settings.digits),
      }),
      payload: { bookingId: refund.booking.id, href: `/account/bookings/${refund.booking.code}` },
    });
  });
}

/**
 * A-05 / A-07: refunds `amount` beyond the policy, out of what the platform
 * still holds for this booking (never money already paid to the hall).
 * Runs inside the caller's transaction with the booking locked.
 */
export async function issueExtraRefundLocked(
  tx: Tx,
  actor: AdminActor,
  bookingId: string,
  amount: number,
  reason: string,
  settings: BookingSettings & Timing,
) {
  const b = await tx.booking.findUniqueOrThrow({
    where: { id: bookingId },
    select: { ...financeSelect, customerId: true, hallId: true, refundAmount: true },
  });
  const finance = toRow(b, settings).finance;
  if (amount > maxExtraRefund(finance))
    throw new AdminError("amountTooHigh", { amount: "amountTooHigh" });
  const refund = await refundDeposit(tx, b, amount, actor.id, `ADMIN: ${reason}`);
  if (!refund) throw new AdminError("amountTooHigh", { amount: "amountTooHigh" });
  await tx.booking.update({
    where: { id: b.id },
    data: { refundAmount: (b.refundAmount ?? 0) + amount },
  });
  await writeAudit(tx, {
    actorId: actor.id,
    action: "ADMIN_REFUND",
    entityType: "Booking",
    entityId: b.id,
    before: { refundAmount: b.refundAmount, heldByPlatform: finance.heldByPlatform },
    after: {
      refundAmount: (b.refundAmount ?? 0) + amount,
      amount,
      reason,
      transactionId: refund.id,
    },
  });
  await notify(tx, {
    userIds: [b.customerId, b.hall.managerId],
    type: "ADMIN_REFUND",
    title: t.notifications.adminRefundTitle,
    body: fmt(t.notifications.adminRefundBody, {
      code: b.code,
      amount: formatMoney(amount, b.currency, settings.digits),
    }),
    payload: { bookingId: b.id },
  });
  return refund;
}

export async function issueExtraRefund(
  actor: AdminActor,
  input: unknown,
  settings: BookingSettings & Timing,
) {
  assertAdmin(actor);
  const { bookingId, amount, reason } = parseOrThrow(issueRefundSchema, input);
  return prisma.$transaction(async (tx) => {
    await lockBooking(tx, bookingId);
    return issueExtraRefundLocked(tx, actor, bookingId, amount!, reason, settings);
  });
}

/** A-05: the platform cancels a booking (suspension, force majeure): 100% refund. */
export async function adminCancelBooking(
  actor: AdminActor,
  input: unknown,
  settings: BookingSettings,
  now: Date = new Date(),
) {
  assertAdmin(actor);
  const { bookingId, reason } = parseOrThrow(adminCancelSchema, input);
  return cancelBooking(actor, bookingId, settings, now, reason);
}

// ─── Views ────────────────────────────────────────────────────────────────

/** A-03: one booking as the admin sees it: details, money trail, settlement, disputes. */
export async function getAdminBooking(actor: AdminActor, code: string, settings: Timing) {
  assertAdmin(actor);
  const b = await prisma.booking.findUnique({
    where: { code },
    select: {
      ...financeSelect,
      guests: true,
      hallPrice: true,
      packagePrice: true,
      servicesTotal: true,
      depositPercent: true,
      expiresAt: true,
      paidAt: true,
      confirmDeadline: true,
      confirmedAt: true,
      rejectionReason: true,
      cancelledBy: true,
      cancelledAt: true,
      refundAmount: true,
      createdAt: true,
      customer: { select: { id: true, name: true, email: true, phone: true, status: true } },
      package: { select: { name: true } },
      services: {
        select: { id: true, quantity: true, lineTotal: true, service: { select: { name: true } } },
      },
    },
  });
  if (!b) return null;
  const [txns, disputes, audit] = await Promise.all([
    prisma.transaction.findMany({
      where: { bookingId: b.id },
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        type: true,
        amount: true,
        currency: true,
        method: true,
        status: true,
        gatewayRef: true,
        receiptUrl: true,
        createdAt: true,
      },
    }),
    prisma.dispute.findMany({
      where: { bookingId: b.id },
      orderBy: { createdAt: "desc" },
      include: {
        openedBy: { select: { name: true, role: true } },
        resolvedBy: { select: { name: true } },
      },
    }),
    prisma.auditLog.findMany({
      where: { entityType: "Booking", entityId: b.id },
      orderBy: { createdAt: "asc" },
      include: { actor: { select: { name: true, role: true } } },
    }),
  ]);
  return { booking: toRow(b, settings), raw: b, txns, disputes, audit };
}

/** A-10: what the platform holds and owes right now. */
export async function platformMoneySummary(settings: Timing) {
  const bookings = await prisma.booking.findMany({
    where: { transactions: { some: { type: "DEPOSIT", status: "SUCCEEDED" } } },
    select: financeSelect,
  });
  const rows = bookings.map((b) => toRow(b, settings));
  const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((s, r) => s + f(r), 0);
  const [pendingReceipts, pendingRefunds] = await Promise.all([
    prisma.transaction.aggregate({
      where: { type: "DEPOSIT", method: "BANK_TRANSFER", status: "PENDING" },
      _count: true,
      _sum: { amount: true },
    }),
    prisma.transaction.aggregate({
      where: { type: "REFUND", status: "PENDING" },
      _count: true,
      _sum: { amount: true },
    }),
  ]);
  return {
    held: sum((r) => r.finance.heldByPlatform),
    commissionEarned: sum((r) => r.finance.commissionTaken),
    payoutsReleased: sum((r) => r.finance.payoutReceived),
    payoutsDue: sum((r) => (r.settlement.releasable ? r.settlement.payout : 0)),
    payoutsDueCount: rows.filter((r) => r.settlement.releasable).length,
    receiptsCount: pendingReceipts._count,
    receiptsAmount: pendingReceipts._sum.amount ?? 0,
    refundsToSendCount: pendingRefunds._count,
    refundsToSendAmount: pendingRefunds._sum.amount ?? 0,
  };
}

export { BookingError };
