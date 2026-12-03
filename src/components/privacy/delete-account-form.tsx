"use client";

import * as React from "react";
import { t } from "@/lib/i18n";
import { deleteMyAccountAction } from "@/server/privacy/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Field } from "@/components/ui/field";
import { FormError } from "@/components/auth/form-error";
import { errorText } from "@/components/auth/use-action-form";

const p = t.privacyCenter;

/** Closes a customer account after the user types the confirmation phrase. */
export function DeleteAccountForm() {
  const [phrase, setPhrase] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();
  return (
    <form
      className="flex flex-col gap-4"
      data-testid="delete-account"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const result = await deleteMyAccountAction(phrase);
          if (result && !result.ok) setError(errorText(result.error) ?? t.errors.generic);
        });
      }}
    >
      <Field id="delete-confirm" label={p.confirmLabel} hint={p.confirmHint}>
        <Input
          value={phrase}
          onChange={(e) => setPhrase(e.target.value)}
          autoComplete="off"
          required
        />
      </Field>
      <FormError message={error} />
      <Button type="submit" variant="danger" disabled={pending} className="self-start">
        {pending ? p.deleting : p.deleteButton}
      </Button>
    </form>
  );
}
