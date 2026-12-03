"use client";

import * as React from "react";
import { t } from "@/lib/i18n";
import { cancelBookingAction } from "@/server/bookings/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FormError } from "@/components/auth/form-error";
import { useBookingAction } from "./use-booking-action";

/**
 * C-10 / H-15: cancellation with the refund shown BEFORE the user confirms.
 * The refund text is computed on the server with the same maths as the cancel.
 */
export function CancelBookingDialog({
  bookingId,
  title,
  refundText,
  hint,
  triggerLabel = t.booking.cancel,
  size = "md",
}: {
  bookingId: string;
  title: string;
  refundText: string;
  hint?: string;
  triggerLabel?: string;
  size?: "md" | "sm";
}) {
  const [open, setOpen] = React.useState(false);
  const { run, pending, formError } = useBookingAction();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size={size}>
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription data-testid="refund-preview">{refundText}</DialogDescription>
        {hint && <p className="text-muted-foreground text-sm">{hint}</p>}
        <FormError message={formError} />
        <div className="flex flex-wrap justify-end gap-2">
          <DialogClose asChild>
            <Button variant="ghost">{t.booking.keep}</Button>
          </DialogClose>
          <Button
            variant="danger"
            disabled={pending}
            onClick={() =>
              run(
                () => cancelBookingAction(bookingId),
                () => setOpen(false),
              )
            }
          >
            {pending ? t.booking.cancelling : t.booking.cancelConfirm}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
