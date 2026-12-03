import "server-only";
import { prisma } from "@/lib/prisma";
import { fmt, t } from "@/lib/i18n";
import { maskIban } from "@/lib/admin/iban";
import { reviewPayoutAccountSchema } from "@/lib/validation/admin";
import { writeAudit } from "@/server/audit";
import { notify } from "@/server/notifications/notify";
import { AdminError, assertAdmin, parseOrThrow, type AdminActor } from "./errors";

/**
 * X-25: a hall's new payout account waits for the admin. Until it is
 * approved, payouts keep going to the approved account (or are held if the
 * hall has none yet). Approving swaps it in; rejecting drops the request.
 */
export async function listPayoutAccountRequests(actor: AdminActor) {
  assertAdmin(actor);
  return prisma.hall.findMany({
    where: { pendingIban: { not: null } },
    orderBy: { payoutAccountRequestedAt: "asc" },
    select: {
      id: true,
      name: true,
      iban: true,
      payoutAccountName: true,
      pendingIban: true,
      pendingPayoutAccountName: true,
      payoutAccountRequestedAt: true,
      manager: { select: { name: true } },
    },
  });
}

export async function reviewPayoutAccount(actor: AdminActor, input: unknown) {
  assertAdmin(actor);
  const { hallId, approve, note } = parseOrThrow(reviewPayoutAccountSchema, input);
  return prisma.$transaction(async (tx) => {
    // Row lock: a manager editing the request at the same moment waits for this decision.
    await tx.$queryRaw`SELECT id FROM "Hall" WHERE id = ${hallId} FOR UPDATE`;
    const hall = await tx.hall.findUnique({
      where: { id: hallId },
      select: {
        id: true,
        name: true,
        managerId: true,
        iban: true,
        payoutAccountName: true,
        pendingIban: true,
        pendingPayoutAccountName: true,
      },
    });
    if (!hall) throw new AdminError("notFound");
    if (!hall.pendingIban) throw new AdminError("actionNotAllowed");
    const clear = {
      pendingIban: null,
      pendingPayoutAccountName: null,
      payoutAccountRequestedAt: null,
    };
    await tx.hall.update({
      where: { id: hall.id },
      data: approve
        ? { ...clear, iban: hall.pendingIban, payoutAccountName: hall.pendingPayoutAccountName }
        : clear,
    });
    const masked = (iban: string | null) => (iban ? maskIban(iban) : null);
    await writeAudit(tx, {
      actorId: actor.id,
      action: approve ? "PAYOUT_ACCOUNT_APPROVED" : "PAYOUT_ACCOUNT_REJECTED",
      entityType: "Hall",
      entityId: hall.id,
      before: { accountName: hall.payoutAccountName, iban: masked(hall.iban) },
      after: {
        accountName: hall.pendingPayoutAccountName,
        iban: masked(hall.pendingIban),
        ...(note ? { note } : {}),
      },
    });
    await notify(tx, {
      userIds: [hall.managerId],
      type: approve ? "PAYOUT_ACCOUNT_APPROVED" : "PAYOUT_ACCOUNT_REJECTED",
      title: approve
        ? t.notifications.payoutAccountApprovedTitle
        : t.notifications.payoutAccountRejectedTitle,
      body: approve
        ? fmt(t.notifications.payoutAccountApprovedBody, { hall: hall.name })
        : fmt(t.notifications.payoutAccountRejectedBody, { hall: hall.name, note }),
      payload: { hallId: hall.id, href: "/hall-dashboard/finances" },
    });
  });
}
