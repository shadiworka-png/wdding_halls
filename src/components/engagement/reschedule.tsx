"use client";

import * as React from "react";
import Link from "next/link";
import { fmt, t } from "@/lib/i18n";
import { PERIODS } from "@/lib/validation/hall";
import {
  decideRescheduleAction,
  requestRescheduleAction,
  withdrawRescheduleAction,
} from "@/server/engagement/actions";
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
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/auth/form-error";
import { useEngagementAction } from "./use-engagement-action";

const r = t.reschedule;

/** C-15: the customer asks to move a confirmed booking. */
export function RescheduleDialog({
  bookingId,
  code,
  hint,
  minDate,
  maxDate,
  calendarHref,
}: {
  bookingId: string;
  code: string;
  hint: string;
  minDate: string;
  maxDate: string;
  calendarHref: string;
}) {
  const [open, setOpen] = React.useState(false);
  const [date, setDate] = React.useState("");
  const [period, setPeriod] = React.useState<(typeof PERIODS)[number]>("EVENING");
  const [note, setNote] = React.useState("");
  const { run, pending, formError, fieldErrors } = useEngagementAction();
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">{r.request}</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{fmt(r.dialogTitle, { code })}</DialogTitle>
        <DialogDescription>{hint}</DialogDescription>
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              () => requestRescheduleAction({ bookingId, date, period, note }),
              () => setOpen(false),
            );
          }}
        >
          <Link
            href={calendarHref}
            target="_blank"
            className="text-primary text-sm underline-offset-4 hover:underline"
          >
            {r.checkCalendar}
          </Link>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="rs-date" label={r.newDate} error={fieldErrors.date}>
              <Input
                type="date"
                dir="ltr"
                min={minDate}
                max={maxDate}
                value={date}
                onChange={(e) => setDate(e.target.value)}
                required
              />
            </Field>
            <Field id="rs-period" label={r.newPeriod} error={fieldErrors.period}>
              <NativeSelect
                value={period}
                onChange={(e) => setPeriod(e.target.value as (typeof PERIODS)[number])}
              >
                {PERIODS.map((p) => (
                  <option key={p} value={p}>
                    {t.period[p]}
                  </option>
                ))}
              </NativeSelect>
            </Field>
          </div>
          <Field id="rs-note" label={r.note} error={fieldErrors.note}>
            <Textarea
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          <FormError message={formError} />
          <div className="flex justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                {r.cancel}
              </Button>
            </DialogClose>
            <Button type="submit" disabled={pending}>
              {pending ? r.sending : r.submit}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function WithdrawRescheduleButton({ requestId }: { requestId: string }) {
  const { run, pending, formError } = useEngagementAction();
  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => run(() => withdrawRescheduleAction(requestId))}
        >
          {r.withdraw}
        </Button>
      </div>
      <FormError message={formError} />
    </div>
  );
}

/** C-15: the hall manager approves or declines (with a reason). */
export function RescheduleDecision({ requestId }: { requestId: string }) {
  const [open, setOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const approve = useEngagementAction();
  const decline = useEngagementAction();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <Button
          size="sm"
          disabled={approve.pending}
          onClick={() =>
            approve.run(() => decideRescheduleAction({ requestId, decision: "APPROVE" }))
          }
        >
          {r.approve}
        </Button>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button size="sm" variant="outline">
              {r.decline}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogTitle>{r.declineTitle}</DialogTitle>
            <form
              className="flex flex-col gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                decline.run(
                  () => decideRescheduleAction({ requestId, decision: "DECLINE", reason }),
                  () => setOpen(false),
                );
              }}
            >
              <Field id="rs-decline" label={r.declineReason} error={decline.fieldErrors.reason}>
                <Textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
              </Field>
              <FormError message={decline.formError} />
              <div className="flex justify-end gap-2">
                <DialogClose asChild>
                  <Button type="button" variant="ghost">
                    {r.cancel}
                  </Button>
                </DialogClose>
                <Button type="submit" disabled={decline.pending}>
                  {r.confirmDecline}
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      <FormError message={approve.formError} />
    </div>
  );
}
