"use client";

import * as React from "react";
import { fmt, t } from "@/lib/i18n";
import { confirmBookingAction, rejectBookingAction } from "@/server/bookings/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { FormError } from "@/components/auth/form-error";
import { useBookingAction } from "./use-booking-action";

/** H-07: confirm, or reject with a required reason (full refund to the customer). */
export function HallBookingActions({ bookingId, code }: { bookingId: string; code: string }) {
  const confirm = useBookingAction();
  const reject = useBookingAction();
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={confirm.pending}
          onClick={() => confirm.run(() => confirmBookingAction(bookingId))}
        >
          {confirm.pending ? t.booking.confirming : t.booking.confirm}
          <span className="sr-only"> {code}</span>
        </Button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline">
              {t.booking.reject}
              <span className="sr-only"> {code}</span>
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogTitle>{fmt(t.booking.rejectTitle, { code })}</DialogTitle>
            <DialogDescription>{t.booking.rejectHint}</DialogDescription>
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                reject.run(
                  () => rejectBookingAction({ bookingId, reason }),
                  () => setOpen(false),
                );
              }}
            >
              <Field
                id={`reason-${bookingId}`}
                label={t.booking.rejectReason}
                error={reject.fieldErrors.reason}
              >
                <Textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  required
                  minLength={5}
                />
              </Field>
              <FormError message={reject.fieldErrors.reason ? null : reject.formError} />
              <div className="flex flex-wrap justify-end gap-2">
                <DialogClose asChild>
                  <Button type="button" variant="ghost">
                    {t.booking.keep}
                  </Button>
                </DialogClose>
                <Button type="submit" variant="danger" disabled={reject.pending}>
                  {t.booking.rejectConfirm}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      <FormError message={confirm.formError} />
    </div>
  );
}
