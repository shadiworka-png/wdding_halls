"use client";

import * as React from "react";
import { fmt, t } from "@/lib/i18n";
import {
  inviteStaffAction,
  removeStaffLinkAction,
  updateStaffLinkAction,
} from "@/server/hall-dashboard/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { FormError } from "@/components/auth/form-error";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useDashboardAction } from "./use-dashboard-action";

/** H-14: invite a staff member by mobile number to one or more of the manager's halls. */
export function StaffInviteForm({ halls }: { halls: { id: string; name: string }[] }) {
  const s = t.hallDashboard.staff;
  const action = useDashboardAction();
  const [name, setName] = React.useState("");
  const [phone, setPhone] = React.useState("");
  const [hallIds, setHallIds] = React.useState<string[]>(halls.length === 1 ? [halls[0]!.id] : []);
  const [canBlockDates, setCanBlockDates] = React.useState(false);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        action.run(
          () => inviteStaffAction({ name, phone, hallIds, canBlockDates }),
          () => {
            setName("");
            setPhone("");
            setCanBlockDates(false);
          },
        );
      }}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="staff-name" label={s.name} error={action.fieldErrors.name}>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            autoComplete="off"
          />
        </Field>
        <Field id="staff-phone" label={s.phone} hint={s.phoneHint} error={action.fieldErrors.phone}>
          <Input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
            type="tel"
            dir="ltr"
            inputMode="tel"
            autoComplete="off"
          />
        </Field>
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">{s.halls}</legend>
        <div className="flex flex-wrap gap-3">
          {halls.map((h) => (
            <label
              key={h.id}
              className="border-input has-[:checked]:border-primary has-[:checked]:bg-primary-soft flex items-center gap-2 rounded-md border px-3 py-2"
            >
              <input
                type="checkbox"
                className="accent-primary size-4"
                checked={hallIds.includes(h.id)}
                onChange={(e) =>
                  setHallIds((ids) =>
                    e.target.checked ? [...ids, h.id] : ids.filter((x) => x !== h.id),
                  )
                }
              />
              {h.name}
            </label>
          ))}
        </div>
        {action.fieldErrors.hallIds && (
          <p role="alert" className="text-danger text-sm">
            {action.fieldErrors.hallIds}
          </p>
        )}
      </fieldset>
      <label className="flex items-center gap-2">
        <input
          type="checkbox"
          className="accent-primary size-4"
          checked={canBlockDates}
          onChange={(e) => setCanBlockDates(e.target.checked)}
        />
        {s.canBlockDates}
      </label>
      <FormError message={action.formError} />
      <div>
        <Button type="submit" disabled={action.pending}>
          {action.pending ? s.saving : s.save}
        </Button>
      </div>
    </form>
  );
}

/** One staff member's rights on one hall: toggle date blocking, or remove them from the hall. */
export function StaffLinkControls({
  staffId,
  staffName,
  hallName,
  canBlockDates,
}: {
  staffId: string;
  staffName: string;
  hallName: string;
  canBlockDates: boolean;
}) {
  const s = t.hallDashboard.staff;
  const update = useDashboardAction();
  const remove = useDashboardAction();
  const [open, setOpen] = React.useState(false);
  const label = fmt(s.removeFrom, { name: staffName, hall: hallName });
  return (
    <div className="flex flex-wrap items-center gap-3">
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="accent-primary size-4"
          checked={canBlockDates}
          disabled={update.pending}
          onChange={(e) =>
            update.run(() => updateStaffLinkAction({ staffId, canBlockDates: e.target.checked }))
          }
        />
        {s.blockRight}
        <span className="sr-only">
          {" "}
          – {staffName}، {hallName}
        </span>
      </label>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger asChild>
          <Button size="sm" variant="ghost">
            {s.remove}
            <span className="sr-only"> – {label}</span>
          </Button>
        </DialogTrigger>
        <DialogContent>
          <DialogTitle>{label}</DialogTitle>
          <DialogDescription>{s.subtitle}</DialogDescription>
          <FormError message={remove.formError} />
          <div className="flex flex-wrap justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                {t.booking.keep}
              </Button>
            </DialogClose>
            <Button
              variant="danger"
              disabled={remove.pending}
              onClick={() =>
                remove.run(
                  () => removeStaffLinkAction({ staffId }),
                  () => setOpen(false),
                )
              }
            >
              {s.remove}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
      <FormError message={update.formError} />
    </div>
  );
}
