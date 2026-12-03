"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { z } from "zod";
import { t } from "@/lib/i18n";
import { capacitySchema } from "@/lib/validation/hall";
import { updateHallStepAction } from "@/server/halls/actions";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormError } from "@/components/auth/form-error";
import { errorText } from "@/components/auth/use-action-form";
import { FormActions, SensitiveHint } from "./form-actions";
import { useHallAction } from "./use-hall-action";
import { Notice } from "./notice";

type Values = z.input<typeof capacitySchema>;

export function CapacityForm({
  hallId,
  defaults,
  next,
  backHref,
  approved,
}: {
  hallId: string;
  defaults: { capacityMin: number; capacityMax: number };
  next: string;
  backHref: string;
  approved: boolean;
}) {
  const { register, handleSubmit, setError, formState } = useForm<Values>({
    resolver: zodResolver(capacitySchema, undefined, { raw: true }),
    defaultValues: {
      capacityMin: defaults.capacityMin || ("" as unknown as number),
      capacityMax: defaults.capacityMax || ("" as unknown as number),
    },
  });
  const { run, pending, formError, notice } = useHallAction(setError);
  const e = formState.errors;
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={handleSubmit((v) =>
        run(() => updateHallStepAction(hallId, "capacity", v), { next }),
      )}
    >
      <p className="text-muted-foreground text-sm">{t.hallForm.capacityHint}</p>
      <SensitiveHint show={approved} />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field
          id="h-cap-min"
          label={t.hallForm.capacityMin}
          error={errorText(e.capacityMin?.message)}
        >
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            dir="ltr"
            className="text-end"
            {...register("capacityMin")}
          />
        </Field>
        <Field
          id="h-cap-max"
          label={t.hallForm.capacityMax}
          error={errorText(e.capacityMax?.message)}
        >
          <Input
            type="number"
            inputMode="numeric"
            min={1}
            dir="ltr"
            className="text-end"
            {...register("capacityMax")}
          />
        </Field>
      </div>
      <FormError message={formError} />
      <Notice message={notice} />
      <FormActions pending={pending} backHref={backHref} />
    </form>
  );
}
