"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { t } from "@/lib/i18n";
import { customerEmailSignUpSchema } from "@/lib/validation/auth";
import { registerCustomerWithEmailAction } from "@/server/auth/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormError } from "./form-error";
import { errorText, useActionForm } from "./use-action-form";

type Values = z.input<typeof customerEmailSignUpSchema>;

export function CustomerEmailSignUpForm() {
  const { register, handleSubmit, setError, formState } = useForm<Values>({
    resolver: zodResolver(customerEmailSignUpSchema),
  });
  const { run, pending, formError } = useActionForm(setError);
  const e = formState.errors;

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={handleSubmit((v) => run(() => registerCustomerWithEmailAction(v)))}
    >
      <Field id="c-name" label={t.auth.name} error={errorText(e.name?.message)}>
        <Input autoComplete="name" {...register("name")} />
      </Field>
      <Field id="c-email" label={t.auth.email} error={errorText(e.email?.message)}>
        <Input
          type="email"
          autoComplete="email"
          dir="ltr"
          className="text-end"
          {...register("email")}
        />
      </Field>
      <Field
        id="c-password"
        label={t.auth.password}
        hint={t.auth.passwordHint}
        error={errorText(e.password?.message)}
      >
        <Input
          type="password"
          autoComplete="new-password"
          dir="ltr"
          className="text-end"
          {...register("password")}
        />
      </Field>
      <FormError message={formError} />
      <Button type="submit" disabled={pending}>
        {pending ? t.auth.creating : t.auth.submitSignUp}
      </Button>
    </form>
  );
}
