"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { t } from "@/lib/i18n";
import { profileNameSchema } from "@/lib/validation/auth";
import { updateProfileNameAction } from "@/server/auth/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import { FormError } from "./form-error";
import { errorText, useActionForm } from "./use-action-form";

type Values = z.input<typeof profileNameSchema>;

export function ProfileNameForm({ defaultName }: { defaultName: string }) {
  const { register, handleSubmit, setError, formState } = useForm<Values>({
    resolver: zodResolver(profileNameSchema),
    defaultValues: { name: defaultName },
  });
  const { run, pending, formError } = useActionForm(setError);

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={handleSubmit((v) =>
        run(
          () => updateProfileNameAction(v),
          () => toast({ title: t.profile.saved, variant: "success" }),
        ),
      )}
    >
      <Field
        id="profile-name"
        label={t.auth.name}
        error={errorText(formState.errors.name?.message)}
      >
        <Input autoComplete="name" {...register("name")} />
      </Field>
      <FormError message={formError} />
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? t.profile.saving : t.profile.save}
      </Button>
    </form>
  );
}
