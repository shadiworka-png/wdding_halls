"use client";

import * as React from "react";
import { fmt, t } from "@/lib/i18n";
import { formatIban, maskIban } from "@/lib/admin/iban";
import { setPayoutAccountAction } from "@/server/hall-dashboard/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormError } from "@/components/auth/form-error";
import { Notice } from "@/components/hall-form/notice";
import { useDashboardAction } from "./use-dashboard-action";

/** The bank account the platform pays this hall's payouts into (manager only). */
export function PayoutAccountForm({
  hallId,
  hallName,
  accountName,
  iban,
  pendingAccountName,
  pendingIban,
}: {
  hallId: string;
  hallName: string;
  accountName: string | null;
  iban: string | null;
  pendingAccountName: string | null;
  pendingIban: string | null;
}) {
  const [name, setName] = React.useState(pendingAccountName ?? accountName ?? "");
  const shownIban = pendingIban ?? iban;
  const [value, setValue] = React.useState(shownIban ? formatIban(shownIban) : "");
  const [saved, setSaved] = React.useState(false);
  const action = useDashboardAction();
  const p = t.payoutAccount;
  return (
    <form
      className="flex flex-col gap-3"
      data-testid={`payout-account-${hallId}`}
      onSubmit={(e) => {
        e.preventDefault();
        setSaved(false);
        action.run(
          () => setPayoutAccountAction({ hallId, accountName: name, iban: value }),
          () => setSaved(true),
        );
      }}
    >
      <p className="font-medium">{hallName}</p>
      <p className="text-muted-foreground text-sm">
        {iban ? fmt(p.current, { account: `${accountName ?? ""} ${maskIban(iban)}` }) : p.none}
      </p>
      {pendingIban && (
        <p className="text-status-pending text-sm font-medium">
          {fmt(p.pending, { account: `${pendingAccountName ?? ""} ${maskIban(pendingIban)}` })}
        </p>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field
          id={`pa-name-${hallId}`}
          label={p.accountName}
          error={action.fieldErrors.accountName}
        >
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field id={`pa-iban-${hallId}`} label={p.iban} error={action.fieldErrors.iban}>
          <Input dir="ltr" value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
      </div>
      <FormError message={action.formError} />
      <Notice message={saved ? p.saved : null} />
      <Button
        type="submit"
        variant="outline"
        size="sm"
        className="self-start"
        disabled={action.pending}
      >
        {p.save}
      </Button>
    </form>
  );
}
