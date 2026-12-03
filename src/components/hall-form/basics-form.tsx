"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { t } from "@/lib/i18n";
import { basicsSchema, HALL_TYPES } from "@/lib/validation/hall";
import { createHallDraftAction, updateHallStepAction } from "@/server/halls/actions";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import { FormError } from "@/components/auth/form-error";
import { errorText } from "@/components/auth/use-action-form";
import { FormActions, SensitiveHint } from "./form-actions";
import { useHallAction } from "./use-hall-action";
import { Notice } from "./notice";

type Values = z.input<typeof basicsSchema>;

export function BasicsForm({
  hallId,
  defaults,
  next,
  approved = false,
}: {
  hallId?: string;
  defaults?: Partial<Values>;
  next?: string;
  approved?: boolean;
}) {
  const { register, handleSubmit, setError, formState } = useForm<Values>({
    resolver: zodResolver(basicsSchema),
    defaultValues: { name: "", description: "", policies: "", ...defaults },
  });
  const { run, pending, formError, notice } = useHallAction(setError);
  const e = formState.errors;

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={handleSubmit((v) =>
        run(() => (hallId ? updateHallStepAction(hallId, "basics", v) : createHallDraftAction(v)), {
          next,
        }),
      )}
    >
      <Field id="h-name" label={t.hallForm.name} error={errorText(e.name?.message)}>
        <Input autoComplete="organization" {...register("name")} />
      </Field>
      <SensitiveHint show={approved} />
      <Field
        id="h-type"
        label={t.hallForm.type}
        hint={t.hallForm.typeHint}
        error={errorText(e.type?.message)}
      >
        <NativeSelect {...register("type")} defaultValue={defaults?.type ?? ""}>
          <option value="" disabled>
            {t.common.select}
          </option>
          {HALL_TYPES.map((type) => (
            <option key={type} value={type}>
              {t.hallType[type]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <Field
        id="h-description"
        label={t.hallForm.description}
        hint={t.hallForm.descriptionHint}
        error={errorText(e.description?.message)}
      >
        <Textarea rows={6} {...register("description")} />
      </Field>
      <Field
        id="h-policies"
        label={t.hallForm.policies}
        hint={t.hallForm.policiesHint}
        error={errorText(e.policies?.message)}
      >
        <Textarea rows={4} {...register("policies")} />
      </Field>
      <FormError message={formError} />
      <Notice message={notice} />
      <FormActions pending={pending} label={hallId ? undefined : t.hallForm.start} />
    </form>
  );
}
