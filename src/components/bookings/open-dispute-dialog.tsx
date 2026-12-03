"use client";

import * as React from "react";
import { fmt, t } from "@/lib/i18n";
import { openDisputeAction } from "@/server/bookings/actions";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/auth/form-error";
import { useBookingAction } from "./use-booking-action";

/** A-07: the customer or the hall manager asks the platform to step in on a paid booking. */
export function OpenDisputeDialog({ bookingId, code }: { bookingId: string; code: string }) {
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const { run, pending, formError, fieldErrors } = useBookingAction();
  const d = t.dispute;
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm">
          {d.open}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{fmt(d.title, { code })}</DialogTitle>
        <DialogDescription>{d.hint}</DialogDescription>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => openDisputeAction({ bookingId, reason }),
              () => {
                setOpen(false);
                setReason("");
              },
            );
          }}
        >
          <Field id="dispute-reason" label={d.reason} error={fieldErrors.reason}>
            <Textarea
              rows={4}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              required
            />
          </Field>
          <FormError message={formError} />
          <div className="flex flex-wrap justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                {t.booking.keep}
              </Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? d.sending : d.submit}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
