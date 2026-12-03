"use client";

import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { t } from "@/lib/i18n";
import { DAY_TYPES, PERIODS, priceKey, pricesSchema } from "@/lib/validation/hall";
import { saveHallPricesAction } from "@/server/halls/actions";
import { Input } from "@/components/ui/input";
import { FormError } from "@/components/auth/form-error";
import { errorText } from "@/components/auth/use-action-form";
import { FormActions } from "./form-actions";
import { useHallAction } from "./use-hall-action";
import { Notice } from "./notice";

type Values = Record<string, string>;

function minorToInput(minor: number) {
  return minor % 100 === 0 ? String(minor / 100) : (minor / 100).toFixed(2);
}

export function PricesForm({
  hallId,
  prices,
  currencyLabel,
  next,
  backHref,
}: {
  hallId: string;
  prices: { period: string; dayType: string; price: number }[];
  currencyLabel: string;
  next: string;
  backHref: string;
}) {
  const defaults: Values = {};
  for (const p of prices) defaults[`${p.period}_${p.dayType}`] = minorToInput(p.price);
  const { register, handleSubmit, setError, formState } = useForm<Values>({
    resolver: zodResolver(pricesSchema, undefined, { raw: true }) as unknown as Resolver<Values>,
    defaultValues: defaults,
  });
  const { run, pending, formError, notice } = useHallAction(setError);
  const e = formState.errors;
  const gridError = (e as Record<string, { message?: string } | undefined>).form?.message;

  return (
    <form
      noValidate
      className="flex flex-col gap-5"
      onSubmit={handleSubmit((v) => run(() => saveHallPricesAction(hallId, v), { next }))}
    >
      <p className="text-muted-foreground text-sm">{t.hallForm.pricesIntro}</p>
      {PERIODS.map((period) => (
        <fieldset key={period} className="border-border rounded-lg border p-4">
          <legend className="px-1 font-semibold">{t.period[period]}</legend>
          <div className="grid gap-4 sm:grid-cols-3">
            {DAY_TYPES.map((dayType) => {
              const key = priceKey(period, dayType);
              const err = errorText(e[key]?.message);
              const id = `price-${key}`;
              return (
                <div key={dayType} className="flex flex-col gap-1.5">
                  <label htmlFor={id} className="text-sm">
                    {t.hallForm.dayType[dayType]}
                  </label>
                  <div className="relative">
                    <Input
                      id={id}
                      aria-invalid={err ? true : undefined}
                      aria-describedby={err ? `${id}-error` : undefined}
                      inputMode="decimal"
                      dir="ltr"
                      // dir="ltr": ps = left, where the currency label sits (end-3 in RTL).
                      className="ps-12 text-end"
                      {...register(key)}
                    />
                    <span
                      aria-hidden
                      className="text-muted-foreground pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs"
                    >
                      {currencyLabel}
                    </span>
                  </div>
                  {err && (
                    <p id={`${id}-error`} role="alert" className="text-danger text-xs">
                      {err}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>
      ))}
      <FormError message={errorText(gridError) ?? formError} />
      <Notice message={notice} />
      <FormActions pending={pending} backHref={backHref} />
    </form>
  );
}
