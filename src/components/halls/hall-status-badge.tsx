import { t } from "@/lib/i18n";
import type { HallStatusValue } from "@/lib/halls/status";
import { Badge, type BadgeProps } from "@/components/ui/badge";

const variant: Record<HallStatusValue, BadgeProps["variant"]> = {
  DRAFT: "neutral",
  UNDER_REVIEW: "pending",
  NEEDS_CHANGES: "pending",
  APPROVED: "success",
  REJECTED: "danger",
  SUSPENDED: "danger",
  HIDDEN: "closed",
};

/** Hall status: colour AND a text label. */
export function HallStatusBadge({ status }: { status: HallStatusValue }) {
  return (
    <Badge variant={variant[status]}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {t.hallStatus[status]}
    </Badge>
  );
}
