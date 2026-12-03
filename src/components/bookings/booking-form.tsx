"use client";

import * as React from "react";
import { t, fmt } from "@/lib/i18n";
import { formatMoney, formatNumber, type DigitStyle } from "@/lib/format";
import { dayTypeFor, priceFor, type PriceRow } from "@/lib/halls/pricing";
import { computeQuote } from "@/lib/bookings/money";
import { isIsoDate } from "@/lib/dates";
import { PERIODS } from "@/lib/validation/hall";
import type { PeriodValue } from "@/lib/halls/availability";
import type { SeasonRange } from "@/server/settings/defaults";
import { createBookingAction } from "@/server/bookings/actions";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/auth/form-error";
import { useBookingAction } from "./use-booking-action";

type Props = {
  hall: { id: string; capacityMax: number };
  pricing: PriceRow[];
  packages: {
    id: string;
    name: string;
    description: string;
    price: number;
    maxGuests: number | null;
  }[];
  services: { id: string; name: string; priceType: "FLAT" | "PER_GUEST"; price: number }[];
  rules: {
    depositPercent: number;
    weekendDays: number[];
    seasons: SeasonRange[];
    currency: string;
    digits: DigitStyle;
    paymentTimeoutHours: number;
  };
  minDate: string;
  maxDate: string;
  initial: { date?: string; period?: PeriodValue };
};

/**
 * C-07 booking request. The summary is computed live with the same pure
 * function the server uses; the server prices the booking again on submit.
 */
export function BookingForm({
  hall,
  pricing,
  packages,
  services,
  rules,
  minDate,
  maxDate,
  initial,
}: Props) {
  const [date, setDate] = React.useState(initial.date ?? "");
  const [period, setPeriod] = React.useState<PeriodValue | "">(initial.period ?? "");
  const [guests, setGuests] = React.useState("");
  const [packageId, setPackageId] = React.useState("");
  const [serviceIds, setServiceIds] = React.useState<string[]>([]);
  const { run, pending, formError, fieldErrors } = useBookingAction();
  const money = (m: number) => formatMoney(m, rules.currency, rules.digits);
  const num = (n: number) => formatNumber(n, rules.digits);

  const validDate = isIsoDate(date) && date >= minDate && date <= maxDate;
  const dayType = validDate ? dayTypeFor(date, rules) : null;
  const periodPrice = (p: PeriodValue) => (dayType ? priceFor(pricing, p, dayType) : null);
  const hallPrice = period ? periodPrice(period) : null;
  const guestCount = /^\d+$/.test(guests) ? Number(guests) : 0;
  const pkg = packages.find((p) => p.id === packageId) ?? null;
  const chosen = services.filter((s) => serviceIds.includes(s.id));
  const quote =
    hallPrice !== null
      ? computeQuote({
          hallPrice,
          packagePrice: pkg?.price ?? null,
          services: chosen,
          guests: guestCount,
          depositPercent: rules.depositPercent,
        })
      : null;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    run(() =>
      createBookingAction({ hallId: hall.id, date, period, guests, packageId, serviceIds }),
    );
  }

  return (
    <form onSubmit={submit} className="grid gap-8 lg:grid-cols-[1fr_22rem]" noValidate>
      <div className="flex flex-col gap-5">
        <div className="grid gap-5 sm:grid-cols-2">
          <Field id="date" label={t.booking.date} error={fieldErrors.date}>
            <Input
              type="date"
              name="date"
              value={date}
              min={minDate}
              max={maxDate}
              required
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <Field
            id="period"
            label={t.booking.period}
            error={
              fieldErrors.period ??
              (period && validDate && hallPrice === null ? t.booking.periodNotOffered : undefined)
            }
          >
            <NativeSelect
              name="period"
              value={period}
              required
              onChange={(e) => setPeriod(e.target.value as PeriodValue)}
            >
              <option value="">{t.common.select}</option>
              {PERIODS.map((p) => {
                const price = periodPrice(p);
                return (
                  <option key={p} value={p} disabled={validDate && price === null}>
                    {t.period[p]}
                    {price !== null ? ` · ${money(price)}` : ""}
                  </option>
                );
              })}
            </NativeSelect>
          </Field>
        </div>

        <Field
          id="guests"
          label={t.booking.guests}
          hint={fmt(t.booking.guestsHint, { max: num(hall.capacityMax) })}
          error={fieldErrors.guests}
          className="sm:max-w-xs"
        >
          <Input
            type="number"
            inputMode="numeric"
            name="guests"
            min={1}
            max={hall.capacityMax}
            required
            value={guests}
            onChange={(e) => setGuests(e.target.value)}
          />
        </Field>

        {packages.length > 0 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">{t.booking.package}</legend>
            {fieldErrors.packageId && (
              <p role="alert" className="text-danger text-sm">
                {fieldErrors.packageId}
              </p>
            )}
            {[
              { id: "", name: t.booking.noPackage, description: "", price: 0, maxGuests: null },
              ...packages,
            ].map((p) => (
              <label
                key={p.id || "none"}
                className="border-border has-[:checked]:border-primary has-[:checked]:bg-primary-soft/40 flex cursor-pointer items-start gap-3 rounded-md border p-3"
              >
                <input
                  type="radio"
                  name="packageId"
                  value={p.id}
                  checked={packageId === p.id}
                  onChange={() => setPackageId(p.id)}
                  className="accent-primary mt-1"
                />
                <span className="flex flex-1 flex-col gap-0.5">
                  <span className="flex justify-between gap-3 font-medium">
                    <span>{p.name}</span>
                    {p.id && <span>{money(p.price)}</span>}
                  </span>
                  {p.description && (
                    <span className="text-muted-foreground text-sm">{p.description}</span>
                  )}
                  {p.maxGuests && (
                    <span className="text-muted-foreground text-sm">
                      {fmt(t.booking.upToGuests, { n: num(p.maxGuests) })}
                    </span>
                  )}
                </span>
              </label>
            ))}
          </fieldset>
        )}

        {services.length > 0 && (
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-2 text-sm font-medium">{t.booking.services}</legend>
            {services.map((s) => (
              <label
                key={s.id}
                className="border-border has-[:checked]:border-primary flex cursor-pointer items-center gap-3 rounded-md border p-3"
              >
                <input
                  type="checkbox"
                  name="serviceIds"
                  value={s.id}
                  checked={serviceIds.includes(s.id)}
                  onChange={(e) =>
                    setServiceIds((ids) =>
                      e.target.checked ? [...ids, s.id] : ids.filter((id) => id !== s.id),
                    )
                  }
                  className="accent-primary"
                />
                <span className="flex flex-1 justify-between gap-3">
                  <span>{s.name}</span>
                  <span className="text-sm">
                    {money(s.price)}{" "}
                    <span className="text-muted-foreground">
                      {s.priceType === "PER_GUEST" ? t.booking.perGuest : t.booking.flat}
                    </span>
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
        )}
      </div>

      <aside className="lg:sticky lg:top-24 lg:self-start">
        <section
          aria-labelledby="summary-title"
          className="border-border bg-surface flex flex-col gap-4 rounded-lg border p-6 shadow-[var(--shadow-card)]"
        >
          <h2 id="summary-title" className="text-lg font-semibold">
            {t.booking.summary}
          </h2>
          {quote ? (
            <dl
              className="flex flex-col gap-2 text-sm"
              data-testid="booking-summary"
              aria-live="polite"
            >
              <Row label={t.booking.hallPrice} value={money(quote.hallPrice)} />
              {pkg && (
                <Row
                  label={`${t.booking.packagePrice}: ${pkg.name}`}
                  value={money(quote.packagePrice)}
                />
              )}
              {quote.services.map((l) => (
                <Row
                  key={l.serviceId}
                  label={fmt(t.booking.serviceLine, { name: l.name, qty: num(l.quantity) })}
                  value={money(l.lineTotal)}
                />
              ))}
              <div className="border-border my-1 border-t" />
              <Row label={t.booking.total} value={money(quote.total)} strong />
              <Row
                label={fmt(t.booking.deposit, { percent: num(rules.depositPercent) })}
                value={money(quote.depositAmount)}
                strong
                accent
              />
              <Row label={t.booking.balance} value={money(quote.balanceAmount)} />
            </dl>
          ) : (
            <p className="text-muted-foreground text-sm">{t.calendar.pickDay}</p>
          )}
          <FormError message={formError} />
          <Button type="submit" size="lg" disabled={pending}>
            {pending ? t.booking.submitting : t.booking.submit}
          </Button>
          <p className="text-muted-foreground text-xs">
            {fmt(t.booking.holdNote, { hours: num(rules.paymentTimeoutHours) })}
          </p>
        </section>
      </aside>
    </form>
  );
}

function Row({
  label,
  value,
  strong,
  accent,
}: {
  label: string;
  value: string;
  strong?: boolean;
  accent?: boolean;
}) {
  return (
    <div className="flex justify-between gap-3">
      <dt className={strong ? "font-semibold" : "text-muted-foreground"}>{label}</dt>
      <dd className={accent ? "text-primary font-bold" : strong ? "font-semibold" : undefined}>
        {value}
      </dd>
    </div>
  );
}
