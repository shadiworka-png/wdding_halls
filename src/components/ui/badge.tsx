import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap",
  {
    variants: {
      variant: {
        neutral: "bg-muted text-muted-foreground",
        primary: "bg-primary-soft text-primary",
        success: "bg-success-soft text-success",
        danger: "bg-danger-soft text-danger",
        available: "bg-status-available-soft text-status-available",
        pending: "bg-status-pending-soft text-status-pending",
        booked: "bg-status-booked-soft text-status-booked",
        closed: "bg-status-closed-soft text-status-closed",
      },
    },
    defaultVariants: { variant: "neutral" },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

type SlotState = keyof typeof t.slotState;
const slotVariant = {
  AVAILABLE: "available",
  PENDING: "pending",
  BOOKED: "booked",
  CLOSED: "closed",
} as const;

/** Slot state badge: colour AND a text label, never colour alone. */
export function SlotStatusBadge({ state, className }: { state: SlotState; className?: string }) {
  return (
    <Badge variant={slotVariant[state]} className={className}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {t.slotState[state]}
    </Badge>
  );
}
