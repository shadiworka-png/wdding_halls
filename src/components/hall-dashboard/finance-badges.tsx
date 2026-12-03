import { t } from "@/lib/i18n";
import type { BalanceState, PayoutState } from "@/lib/hall-dashboard/finance";
import { Badge, type BadgeProps } from "@/components/ui/badge";

const payoutVariant: Record<PayoutState, BadgeProps["variant"]> = {
  NONE: "neutral",
  HELD: "pending",
  DUE: "primary",
  PAID: "success",
};
const balanceVariant: Record<BalanceState, BadgeProps["variant"]> = {
  NONE: "neutral",
  DUE: "pending",
  PAID: "success",
};

/** Payout and balance states: colour AND a text label. */
export function PayoutBadge({ state }: { state: PayoutState }) {
  return <Badge variant={payoutVariant[state]}>{t.hallDashboard.payoutState[state]}</Badge>;
}

export function BalanceBadge({ state }: { state: BalanceState }) {
  return <Badge variant={balanceVariant[state]}>{t.hallDashboard.balanceState[state]}</Badge>;
}
