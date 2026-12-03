import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { bookingFinance, canRecordBalance, summarizeFinances } from "@/lib/hall-dashboard/finance";
import { recordBalanceSchema } from "@/lib/validation/hall-dashboard";
import { payoutAccountSchema } from "@/lib/validation/admin";
import { maskIban } from "@/lib/admin/iban";
import { writeAudit } from "@/server/audit";
import type { Settings } from "@/server/settings/defaults";
import { DashboardError, requireHallCapability, type Actor } from "./access";
import { parseOrThrow } from "./parse";

/**
 * H-09 / H-10: the hall's money. Managers only (staff never see finances).
 * Deposits are held by the platform; the hall sees what is held, the
 * commission, what is due or paid out, and the balance each customer owes
 * the hall directly.
 */
function assertManager(actor: Actor) {
  if (actor.status !== "ACTIVE" || actor.role !== "HALL_MANAGER")
    throw new DashboardError("forbidden");
}

export async function getHallFinances(
  actor: Actor,
  filter: { hallId?: string },
  settings: Pick<Settings, "payoutTiming">,
) {
  assertManager(actor);
  const hallWhere: Prisma.HallWhereInput = { managerId: actor.id };
  if (filter.hallId) hallWhere.id = filter.hallId;
  const bookings = await prisma.booking.findMany({
    where: {
      hall: hallWhere,
      transactions: { some: { type: "DEPOSIT", status: "SUCCEEDED" } },
    },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    take: 500,
    select: {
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
      hall: { select: { id: true, name: true } },
      transactions: { select: { type: true, status: true, amount: true } },
    },
  });
  const rows = bookings.map(({ transactions, ...b }) => ({
    ...b,
    finance: bookingFinance(b, transactions, settings.payoutTiming),
    canRecordBalance: canRecordBalance(b),
  }));
  return { rows, summary: summarizeFinances(rows.map((r) => r.finance)) };
}

export type HallFinanceRow = Awaited<ReturnType<typeof getHallFinances>>["rows"][number];

/**
 * H-10: the manager records that the customer paid the remaining balance at
 * the hall. It is the hall's own money (it never passes through the
 * platform, DECISIONS D-07), so no Transaction row is written; the booking is
 * stamped and the action is audited. Recorded once.
 */
export async function recordBalancePaid(actor: Actor, input: unknown, now: Date = new Date()) {
  assertManager(actor);
  const { bookingId } = parseOrThrow(recordBalanceSchema, input);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Booking" WHERE id = ${bookingId} FOR UPDATE`;
    const booking = await tx.booking.findUnique({
      where: { id: bookingId },
      select: {
        id: true,
        hallId: true,
        status: true,
        balanceAmount: true,
        balancePaidAt: true,
        currency: true,
      },
    });
    if (!booking) throw new DashboardError("notFound");
    await requireHallCapability(tx, actor, booking.hallId, "recordBalance");
    if (!canRecordBalance(booking)) throw new DashboardError("balanceNotDue");
    await tx.booking.update({ where: { id: booking.id }, data: { balancePaidAt: now } });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "BALANCE_RECORDED",
      entityType: "Booking",
      entityId: booking.id,
      before: { balancePaidAt: null },
      after: {
        balancePaidAt: now.toISOString(),
        amount: booking.balanceAmount,
        currency: booking.currency,
        method: "CASH_AT_HALL",
      },
    });
  });
}

/**
 * The bank account the platform sends this hall's payouts to. Only the
 * hall's manager sets it (hall data); every change is audited with the old
 * and new account (masked), and the admin sees it on each payout.
 */
export async function setPayoutAccount(actor: Actor, input: unknown) {
  assertManager(actor);
  const { hallId, accountName, iban } = parseOrThrow(payoutAccountSchema, input);
  return prisma.$transaction(async (tx) => {
    await requireHallCapability(tx, actor, hallId, "viewFinances");
    const hall = await tx.hall.findUniqueOrThrow({
      where: { id: hallId },
      select: { iban: true, payoutAccountName: true },
    });
    if (hall.iban === iban && hall.payoutAccountName === accountName) return;
    await tx.hall.update({ where: { id: hallId }, data: { iban, payoutAccountName: accountName } });
    await writeAudit(tx, {
      actorId: actor.id,
      action: "PAYOUT_ACCOUNT_CHANGED",
      entityType: "Hall",
      entityId: hallId,
      before: { accountName: hall.payoutAccountName, iban: hall.iban ? maskIban(hall.iban) : null },
      after: { accountName, iban: maskIban(iban) },
    });
  });
}

/** The manager's halls with their payout account (masked). */
export async function listPayoutAccounts(actor: Actor) {
  assertManager(actor);
  const halls = await prisma.hall.findMany({
    where: { managerId: actor.id },
    orderBy: { createdAt: "asc" },
    select: { id: true, name: true, iban: true, payoutAccountName: true },
  });
  return halls.map((h) => ({
    id: h.id,
    name: h.name,
    accountName: h.payoutAccountName,
    iban: h.iban,
  }));
}
