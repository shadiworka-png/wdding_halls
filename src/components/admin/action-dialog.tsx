"use client";

import * as React from "react";
import { t } from "@/lib/i18n";
import {
  adminCancelBookingAction,
  completeRefundAction,
  issueRefundAction,
  releasePayoutAction,
  reviewPayoutAccountAction,
  reviewReceiptAction,
  setUserStatusAction,
} from "@/server/admin/actions";
import { Button, type ButtonProps } from "@/components/ui/button";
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
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/auth/form-error";
import { useAdminAction } from "./use-admin-action";

/** Server actions an admin dialog can run, by name (closures cannot cross to the client). */
const ACTIONS = {
  reviewReceipt: reviewReceiptAction,
  reviewPayoutAccount: reviewPayoutAccountAction,
  releasePayout: releasePayoutAction,
  completeRefund: completeRefundAction,
  issueRefund: issueRefundAction,
  adminCancel: adminCancelBookingAction,
  setUserStatus: setUserStatusAction,
} as const;

export type AdminDialogField = {
  name: string;
  label: string;
  kind?: "text" | "textarea" | "money";
  hint?: string;
  required?: boolean;
};

/**
 * One confirm dialog for every admin money/user action: a title, what will
 * happen, optional fields (note, bank reference, amount) and a confirm
 * button. Fixed inputs (ids, approve flag) come in `base`.
 */
export function AdminActionDialog({
  action,
  base,
  fields = [],
  trigger,
  triggerVariant = "outline",
  triggerSrLabel,
  title,
  description,
  confirm,
  confirmVariant = "primary",
}: {
  action: keyof typeof ACTIONS;
  base: Record<string, unknown>;
  fields?: AdminDialogField[];
  trigger: string;
  triggerVariant?: ButtonProps["variant"];
  triggerSrLabel?: string;
  title: string;
  description: string;
  confirm: string;
  confirmVariant?: ButtonProps["variant"];
}) {
  const [open, setOpen] = React.useState(false);
  const [values, setValues] = React.useState<Record<string, string>>({});
  const act = useAdminAction();
  const idBase = React.useId();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    act.run(
      () => ACTIONS[action]({ ...base, ...values }),
      () => {
        setOpen(false);
        setValues({});
      },
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) act.reset();
      }}
    >
      <DialogTrigger asChild>
        <Button size="sm" variant={triggerVariant}>
          {trigger}
          {triggerSrLabel && <span className="sr-only"> {triggerSrLabel}</span>}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <DialogDescription>{description}</DialogDescription>
        <form onSubmit={submit} className="flex flex-col gap-4">
          {fields.map((f) => {
            const id = `${idBase}-${f.name}`;
            const common = {
              value: values[f.name] ?? "",
              required: f.required,
              onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
                setValues((v) => ({ ...v, [f.name]: e.target.value })),
            };
            return (
              <Field
                key={f.name}
                id={id}
                label={f.label}
                hint={f.hint}
                error={act.fieldErrors[f.name]}
              >
                {f.kind === "textarea" ? (
                  <Textarea rows={3} {...common} />
                ) : (
                  <Input
                    {...common}
                    inputMode={f.kind === "money" ? "decimal" : undefined}
                    dir={f.kind === "money" ? "ltr" : undefined}
                  />
                )}
              </Field>
            );
          })}
          <FormError message={act.formError} />
          <div className="flex flex-wrap justify-end gap-2">
            <DialogClose asChild>
              <Button type="button" variant="ghost">
                {t.booking.keep}
              </Button>
            </DialogClose>
            <Button type="submit" variant={confirmVariant} disabled={act.pending}>
              {act.pending ? t.admin.common.saving : confirm}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
