"use client";

import * as React from "react";
import { fmt, t } from "@/lib/i18n";
import type { DisputeActionValue } from "@/lib/admin/disputes";
import { resolveDisputeAction } from "@/server/admin/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/auth/form-error";
import { useAdminAction } from "./use-admin-action";

/** A-07: the admin's decision on a dispute: a note and at most one action. */
export function ResolveDisputeForm({
  disputeId,
  actions,
  maxRefund,
}: {
  disputeId: string;
  actions: DisputeActionValue[];
  maxRefund: string;
}) {
  const [action, setAction] = React.useState<DisputeActionValue>("NONE");
  const [amount, setAmount] = React.useState("");
  const [resolution, setResolution] = React.useState("");
  const act = useAdminAction();
  const d = t.admin.disputes;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        act.run(() =>
          resolveDisputeAction({
            disputeId,
            action,
            resolution,
            amount: action === "REFUND" ? amount : undefined,
          }),
        );
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm font-medium">{d.action}</legend>
        {actions.map((a) => (
          <label key={a} className="flex items-center gap-2">
            <input
              type="radio"
              name="dispute-action"
              value={a}
              checked={action === a}
              onChange={() => setAction(a)}
              className="accent-primary size-4"
            />
            {d.actions[a]}
          </label>
        ))}
      </fieldset>
      {action === "REFUND" && (
        <Field
          id="dispute-amount"
          label={d.amount}
          hint={fmt(d.amountHint, { max: maxRefund })}
          error={act.fieldErrors.amount}
        >
          <Input
            inputMode="decimal"
            dir="ltr"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            required
          />
        </Field>
      )}
      <Field id="dispute-resolution" label={d.resolution} error={act.fieldErrors.resolution}>
        <Textarea
          rows={4}
          value={resolution}
          onChange={(e) => setResolution(e.target.value)}
          required
        />
      </Field>
      <FormError message={act.formError} />
      <Button type="submit" disabled={act.pending} className="self-start">
        {act.pending ? t.admin.common.saving : d.resolveConfirm}
      </Button>
    </form>
  );
}
