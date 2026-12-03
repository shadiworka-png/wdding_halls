"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { t } from "@/lib/i18n";
import { hallManagerSignUpSchema } from "@/lib/validation/auth";
import { registerHallManagerAction } from "@/server/auth/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormError } from "./form-error";
import { errorText, useActionForm } from "./use-action-form";

type Values = z.input<typeof hallManagerSignUpSchema>;

export function HallManagerSignUpForm() {
  const { register, handleSubmit, setError, formState } = useForm<Values>({
    resolver: zodResolver(hallManagerSignUpSchema),
  });
  const { run, pending, formError } = useActionForm(setError);
  const e = formState.errors;

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={handleSubmit((v) => run(() => registerHallManagerAction(v)))}
    >
      <p className="bg-primary-soft text-primary rounded-md px-3 py-2 text-sm">
        {t.auth.hallOwnerNote}
      </p>
      <Field id="m-name" label={t.auth.name} error={errorText(e.name?.message)}>
        <Input autoComplete="name" {...register("name")} />
      </Field>
      <Field id="m-email" label={t.auth.email} error={errorText(e.email?.message)}>
        <Input
          type="email"
          autoComplete="email"
          dir="ltr"
          className="text-end"
          {...register("email")}
        />
      </Field>
      <Field id="m-phone" label={t.auth.phone} error={errorText(e.phone?.message)}>
        <Input
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          dir="ltr"
          className="text-end"
          placeholder={t.auth.phonePlaceholder}
          {...register("phone")}
        />
      </Field>
      <Field
        id="m-password"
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
