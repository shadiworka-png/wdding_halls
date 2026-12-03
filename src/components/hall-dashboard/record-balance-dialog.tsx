"use client";

import * as React from "react";
import { fmt, t } from "@/lib/i18n";
import { recordBalanceAction } from "@/server/hall-dashboard/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FormError } from "@/components/auth/form-error";
import { useDashboardAction } from "./use-dashboard-action";

/** H-10: the manager records that the customer paid the remaining balance at the hall. */
export function RecordBalanceDialog({
  bookingId,
  code,
  amount,
  size = "sm",
}: {
  bookingId: string;
  code: string;
  amount: string;
  size?: "sm" | "md";
}) {
  const [open, setOpen] = React.useState(false);
  const action = useDashboardAction();
  const d = t.hallDashboard.detail;
  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) action.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button size={size} variant="secondary">
          {d.recordBalance}
          <span className="sr-only"> {code}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{fmt(d.recordBalanceTitle, { code })}</DialogTitle>
        <DialogDescription>{fmt(d.recordBalanceHint, { amount })}</DialogDescription>
        <FormError message={action.formError} />
        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose asChild>
            <Button type="button" variant="ghost">
              {t.booking.keep}
            </Button>
          </DialogClose>
          <Button
            disabled={action.pending}
            onClick={() =>
              action.run(
                () => recordBalanceAction({ bookingId }),
                () => setOpen(false),
              )
            }
          >
            {action.pending ? d.recording : d.recordBalanceConfirm}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
