"use client";

import { useForm } from "react-hook-form";
import { Check } from "lucide-react";
import { t } from "@/lib/i18n";
import { updateHallStepAction } from "@/server/halls/actions";
import { FormError } from "@/components/auth/form-error";
import { FormActions } from "./form-actions";
import { useHallAction } from "./use-hall-action";
import { Notice } from "./notice";

export function FacilitiesForm({
  hallId,
  options,
  selected,
  next,
  backHref,
}: {
  hallId: string;
  options: string[];
  selected: string[];
  next: string;
  backHref: string;
}) {
  const { register, handleSubmit } = useForm<{ amenities: string[] }>({
    defaultValues: { amenities: selected },
  });
  const { run, pending, formError, notice } = useHallAction();
  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={handleSubmit((v) =>
        run(() => updateHallStepAction(hallId, "facilities", { amenities: v.amenities || [] }), {
          next,
        }),
      )}
    >
      <fieldset>
        <legend className="text-muted-foreground mb-4 text-sm">{t.hallForm.facilitiesIntro}</legend>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {options.map((option, i) => (
            <label
              key={option}
              htmlFor={`amenity-${i}`}
              className="border-input has-[:checked]:border-primary has-[:checked]:bg-primary-soft has-[:focus-visible]:outline-ring flex cursor-pointer items-center gap-3 rounded-md border px-3 py-3 has-[:focus-visible]:outline-2"
            >
              <input
                id={`amenity-${i}`}
                type="checkbox"
                value={option}
                className="peer sr-only"
                {...register("amenities")}
              />
              <span
                aria-hidden
                className="border-input peer-checked:bg-primary peer-checked:border-primary flex size-5 items-center justify-center rounded border text-white"
              >
                <Check className="size-3.5" />
              </span>
              <span>{option}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <FormError message={formError} />
      <Notice message={notice} />
      <FormActions pending={pending} backHref={backHref} />
    </form>
  );
}
