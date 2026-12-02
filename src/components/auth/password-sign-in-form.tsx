"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { t } from "@/lib/i18n";
import { passwordSignInSchema } from "@/lib/validation/auth";
import { signInWithPasswordAction } from "@/server/auth/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormError } from "./form-error";
import { errorText, useActionForm } from "./use-action-form";

type Values = z.input<typeof passwordSignInSchema>;

export function PasswordSignInForm({ callbackUrl }: { callbackUrl?: string }) {
  const { register, handleSubmit, setError, formState } = useForm<Values>({
    resolver: zodResolver(passwordSignInSchema),
  });
  const { run, pending, formError } = useActionForm(setError);
  const e = formState.errors;

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={handleSubmit((v) => run(() => signInWithPasswordAction(v, callbackUrl)))}
    >
      <Field id="identifier" label={t.auth.identifier} error={errorText(e.identifier?.message)}>
        <Input autoComplete="username" dir="ltr" className="text-end" {...register("identifier")} />
      </Field>
      <Field id="password" label={t.auth.password} error={errorText(e.password?.message)}>
        <Input
          type="password"
          autoComplete="current-password"
          dir="ltr"
          className="text-end"
          {...register("password")}
        />
      </Field>
      <FormError message={formError} />
      <Button type="submit" disabled={pending}>
        {pending ? t.auth.signingIn : t.auth.submitSignIn}
      </Button>
    </form>
  );
}
