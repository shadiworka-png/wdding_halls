"use client";

import * as React from "react";
import { Plus, Trash2 } from "lucide-react";
import { t } from "@/lib/i18n";
import { formatIban } from "@/lib/admin/iban";
import { CURRENCIES, PAYOUT_TIMINGS, type SettingsSection } from "@/lib/validation/admin";
import type {
  BankTransferConfig,
  CancellationTier,
  CityConfig,
  FaqItem,
  NotificationReminders,
  SeasonRange,
  SiteContent,
} from "@/server/settings/defaults";
import { updateSettingsAction } from "@/server/admin/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { FormError } from "@/components/auth/form-error";
import { Notice } from "@/components/hall-form/notice";
import { useAdminAction } from "./use-admin-action";

const s = t.admin.settings;

/** One settings section: a card with its own form, save button and result. */
function SectionForm({
  section,
  title,
  values,
  children,
}: {
  section: SettingsSection;
  title: string;
  values: () => unknown;
  children: (fieldErrors: Record<string, string>) => React.ReactNode;
}) {
  const act = useAdminAction();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-4"
          data-testid={`settings-${section}`}
          onSubmit={(e) => {
            e.preventDefault();
            act.run(() => updateSettingsAction(section, values()));
          }}
        >
          {children(act.fieldErrors)}
          <FormError message={act.formError} />
          <Notice message={act.done ? t.admin.common.saved : null} />
          <Button type="submit" disabled={act.pending} className="self-start">
            {act.pending ? t.admin.common.saving : t.admin.common.submit}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function useFields<T extends Record<string, string>>(initial: T) {
  const [v, setV] = React.useState(initial);
  const bind = (k: keyof T) => ({
    value: v[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
      setV((old) => ({ ...old, [k]: e.target.value })),
  });
  return { v, bind };
}

export function MoneySettingsForm(props: {
  depositPercent: number;
  commissionPercent: number;
  payoutTiming: string;
  currency: string;
}) {
  const { v, bind } = useFields({
    depositPercent: String(props.depositPercent),
    commissionPercent: String(props.commissionPercent),
    payoutTiming: props.payoutTiming,
    currency: props.currency,
  });
  return (
    <SectionForm section="money" title={s.sections.money} values={() => v}>
      {(err) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="set-deposit" label={s.depositPercent} error={err.depositPercent}>
            <Input inputMode="decimal" dir="ltr" {...bind("depositPercent")} />
          </Field>
          <Field
            id="set-commission"
            label={s.commissionPercent}
            hint={s.commissionHint}
            error={err.commissionPercent}
          >
            <Input inputMode="decimal" dir="ltr" {...bind("commissionPercent")} />
          </Field>
          <Field id="set-timing" label={s.payoutTiming} error={err.payoutTiming}>
            <NativeSelect {...bind("payoutTiming")}>
              {PAYOUT_TIMINGS.map((p) => (
                <option key={p} value={p}>
                  {t.admin.payouts.timing[p]}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field id="set-currency" label={s.currency} hint={s.currencyHint} error={err.currency}>
            <NativeSelect {...bind("currency")}>
              {CURRENCIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </NativeSelect>
          </Field>
        </div>
      )}
    </SectionForm>
  );
}

export function BookingRulesForm(props: {
  paymentTimeoutHours: number;
  confirmTimeoutHours: number;
  maxUnpaidHoldsPerCustomer: number;
  calendarMonthsAhead: number;
}) {
  const { v, bind } = useFields({
    paymentTimeoutHours: String(props.paymentTimeoutHours),
    confirmTimeoutHours: String(props.confirmTimeoutHours),
    maxUnpaidHoldsPerCustomer: String(props.maxUnpaidHoldsPerCustomer),
    calendarMonthsAhead: String(props.calendarMonthsAhead),
  });
  return (
    <SectionForm section="bookingRules" title={s.sections.bookingRules} values={() => v}>
      {(err) => (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="set-pay-h" label={s.paymentTimeoutHours} error={err.paymentTimeoutHours}>
            <Input inputMode="numeric" dir="ltr" {...bind("paymentTimeoutHours")} />
          </Field>
          <Field id="set-conf-h" label={s.confirmTimeoutHours} error={err.confirmTimeoutHours}>
            <Input inputMode="numeric" dir="ltr" {...bind("confirmTimeoutHours")} />
          </Field>
          <Field id="set-holds" label={s.maxUnpaidHolds} error={err.maxUnpaidHoldsPerCustomer}>
            <Input inputMode="numeric" dir="ltr" {...bind("maxUnpaidHoldsPerCustomer")} />
          </Field>
          <Field id="set-months" label={s.calendarMonthsAhead} error={err.calendarMonthsAhead}>
            <Input inputMode="numeric" dir="ltr" {...bind("calendarMonthsAhead")} />
          </Field>
        </div>
      )}
    </SectionForm>
  );
}

export function CancellationForm(props: {
  cancellationTiers: CancellationTier[];
  hallOrPlatformCancellationRefundPercent: number;
}) {
  const [tiers, setTiers] = React.useState(
    props.cancellationTiers.map((x) => ({
      minDaysBefore: String(x.minDaysBefore),
      refundPercent: String(x.refundPercent),
    })),
  );
  const [hallPercent, setHallPercent] = React.useState(
    String(props.hallOrPlatformCancellationRefundPercent),
  );
  const update = (i: number, k: "minDaysBefore" | "refundPercent", value: string) =>
    setTiers((old) => old.map((x, j) => (j === i ? { ...x, [k]: value } : x)));
  return (
    <SectionForm
      section="cancellation"
      title={s.sections.cancellation}
      values={() => ({
        cancellationTiers: tiers,
        hallOrPlatformCancellationRefundPercent: hallPercent,
      })}
    >
      {(err) => (
        <>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 font-medium">{s.tiers}</legend>
            <p className="text-muted-foreground text-sm">{s.tiersHint}</p>
            {tiers.map((tier, i) => (
              <div key={i} className="flex flex-wrap items-end gap-3">
                <Field
                  id={`tier-days-${i}`}
                  label={s.tierDays}
                  error={err[`cancellationTiers.${i}.minDaysBefore`]}
                  className="w-48"
                >
                  <Input
                    inputMode="numeric"
                    dir="ltr"
                    value={tier.minDaysBefore}
                    onChange={(e) => update(i, "minDaysBefore", e.target.value)}
                  />
                </Field>
                <Field
                  id={`tier-pct-${i}`}
                  label={s.tierPercent}
                  error={err[`cancellationTiers.${i}.refundPercent`]}
                  className="w-48"
                >
                  <Input
                    inputMode="decimal"
                    dir="ltr"
                    value={tier.refundPercent}
                    onChange={(e) => update(i, "refundPercent", e.target.value)}
                  />
                </Field>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={s.removeTier}
                  onClick={() => setTiers((old) => old.filter((_, j) => j !== i))}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            ))}
            {err.cancellationTiers && (
              <p role="alert" className="text-danger text-sm">
                {err.cancellationTiers}
              </p>
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => setTiers((old) => [...old, { minDaysBefore: "", refundPercent: "" }])}
            >
              <Plus aria-hidden />
              {s.addTier}
            </Button>
          </fieldset>
          <Field
            id="set-hall-pct"
            label={s.hallOrPlatformPercent}
            error={err.hallOrPlatformCancellationRefundPercent}
            className="max-w-sm"
          >
            <Input
              inputMode="decimal"
              dir="ltr"
              value={hallPercent}
              onChange={(e) => setHallPercent(e.target.value)}
            />
          </Field>
        </>
      )}
    </SectionForm>
  );
}

export function CalendarSettingsForm(props: { weekendDays: number[]; seasons: SeasonRange[] }) {
  const [days, setDays] = React.useState<number[]>(props.weekendDays);
  const [seasons, setSeasons] = React.useState(props.seasons);
  const update = (i: number, k: keyof SeasonRange, value: string) =>
    setSeasons((old) => old.map((x, j) => (j === i ? { ...x, [k]: value } : x)));
  return (
    <SectionForm
      section="calendar"
      title={s.sections.calendar}
      values={() => ({ weekendDays: days, seasons })}
    >
      {(err) => (
        <>
          <fieldset>
            <legend className="mb-2 font-medium">{s.weekendDays}</legend>
            <div className="flex flex-wrap gap-4">
              {s.weekdays.map((name, d) => (
                <label key={d} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    className="accent-primary size-4"
                    checked={days.includes(d)}
                    onChange={(e) =>
                      setDays((old) =>
                        e.target.checked ? [...old, d] : old.filter((x) => x !== d),
                      )
                    }
                  />
                  {name}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 font-medium">{s.seasons}</legend>
            {seasons.length === 0 && <p className="text-muted-foreground text-sm">{s.noSeasons}</p>}
            {seasons.map((x, i) => (
              <div key={i} className="flex flex-wrap items-end gap-3">
                <Field
                  id={`season-name-${i}`}
                  label={s.seasonName}
                  error={err[`seasons.${i}.name`]}
                  className="min-w-48 flex-1"
                >
                  <Input value={x.name} onChange={(e) => update(i, "name", e.target.value)} />
                </Field>
                <Field
                  id={`season-from-${i}`}
                  label={s.seasonFrom}
                  error={err[`seasons.${i}.from`]}
                >
                  <Input
                    type="date"
                    value={x.from}
                    onChange={(e) => update(i, "from", e.target.value)}
                  />
                </Field>
                <Field id={`season-to-${i}`} label={s.seasonTo} error={err[`seasons.${i}.to`]}>
                  <Input
                    type="date"
                    value={x.to}
                    onChange={(e) => update(i, "to", e.target.value)}
                  />
                </Field>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={s.removeSeason}
                  onClick={() => setSeasons((old) => old.filter((_, j) => j !== i))}
                >
                  <Trash2 aria-hidden />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => setSeasons((old) => [...old, { name: "", from: "", to: "" }])}
            >
              <Plus aria-hidden />
              {s.addSeason}
            </Button>
          </fieldset>
        </>
      )}
    </SectionForm>
  );
}

export function BankSettingsForm(props: BankTransferConfig) {
  const [enabled, setEnabled] = React.useState(props.enabled);
  const { v, bind } = useFields({
    bankName: props.bankName,
    accountName: props.accountName,
    iban: formatIban(props.iban),
  });
  return (
    <SectionForm section="bank" title={s.sections.bank} values={() => ({ ...v, enabled })}>
      {(err) => (
        <>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className="accent-primary size-4"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            {s.bankEnabled}
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="set-bank" label={s.bankName} error={err.bankName}>
              <Input {...bind("bankName")} />
            </Field>
            <Field id="set-acc" label={s.accountName} error={err.accountName}>
              <Input {...bind("accountName")} />
            </Field>
            <Field id="set-iban" label={s.iban} error={err.iban} className="sm:col-span-2">
              <Input dir="ltr" {...bind("iban")} />
            </Field>
          </div>
        </>
      )}
    </SectionForm>
  );
}

export function PlacesForm(props: { cities: CityConfig[]; amenities: string[] }) {
  const { v, bind } = useFields({
    cities: props.cities.map((c) => `${c.name}: ${c.areas.join("، ")}`).join("\n"),
    amenities: props.amenities.join("\n"),
  });
  return (
    <SectionForm section="places" title={s.sections.places} values={() => v}>
      {(err) => (
        <div className="grid gap-4 lg:grid-cols-2">
          <Field id="set-cities" label={s.cities} hint={s.citiesHint} error={err.cities}>
            <Textarea rows={8} {...bind("cities")} />
          </Field>
          <Field
            id="set-amenities"
            label={s.amenities}
            hint={s.amenitiesHint}
            error={err.amenities}
          >
            <Textarea rows={8} {...bind("amenities")} />
          </Field>
        </div>
      )}
    </SectionForm>
  );
}

export function ContentForm(props: SiteContent) {
  const c = t.admin.content;
  const { v, bind } = useFields({
    bannerTitle: props.bannerTitle,
    bannerSubtitle: props.bannerSubtitle,
    terms: props.terms,
    privacy: props.privacy,
  });
  const [faq, setFaq] = React.useState<FaqItem[]>(props.faq);
  const update = (i: number, k: keyof FaqItem, value: string) =>
    setFaq((old) => old.map((x, j) => (j === i ? { ...x, [k]: value } : x)));
  return (
    <SectionForm section="content" title={c.title} values={() => ({ ...v, faq })}>
      {(err) => (
        <>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 font-medium">{c.banner}</legend>
            <Field id="c-title" label={c.bannerTitle} hint={c.bannerHint} error={err.bannerTitle}>
              <Input {...bind("bannerTitle")} />
            </Field>
            <Field id="c-sub" label={c.bannerSubtitle} error={err.bannerSubtitle}>
              <Textarea rows={2} {...bind("bannerSubtitle")} />
            </Field>
          </fieldset>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-1 font-medium">{c.faq}</legend>
            {faq.map((x, i) => (
              <div key={i} className="border-border flex flex-col gap-2 rounded-md border p-3">
                <Field id={`faq-q-${i}`} label={c.question} error={err[`faq.${i}.question`]}>
                  <Input
                    value={x.question}
                    onChange={(e) => update(i, "question", e.target.value)}
                  />
                </Field>
                <Field id={`faq-a-${i}`} label={c.answer} error={err[`faq.${i}.answer`]}>
                  <Textarea
                    rows={3}
                    value={x.answer}
                    onChange={(e) => update(i, "answer", e.target.value)}
                  />
                </Field>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="self-end"
                  onClick={() => setFaq((old) => old.filter((_, j) => j !== i))}
                >
                  <Trash2 aria-hidden />
                  {c.removeFaq}
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="self-start"
              onClick={() => setFaq((old) => [...old, { question: "", answer: "" }])}
            >
              <Plus aria-hidden />
              {c.addFaq}
            </Button>
          </fieldset>
          <Field id="c-terms" label={c.terms} hint={c.pagesHint} error={err.terms}>
            <Textarea rows={8} {...bind("terms")} />
          </Field>
          <Field id="c-privacy" label={c.privacy} hint={c.pagesHint} error={err.privacy}>
            <Textarea rows={8} {...bind("privacy")} />
          </Field>
        </>
      )}
    </SectionForm>
  );
}

/** S-04: when reminders go out. Lists like "7, 1"; validated on the server. */
export function ReminderSettingsForm(props: NotificationReminders) {
  const r = s.reminders;
  const { v, bind } = useFields({
    paymentHoursBefore: props.paymentHoursBefore.join("، "),
    confirmHoursBefore: props.confirmHoursBefore.join("، "),
    eventDaysBeforeCustomer: props.eventDaysBeforeCustomer.join("، "),
    eventDaysBeforeHall: props.eventDaysBeforeHall.join("، "),
    balanceDaysBefore: String(props.balanceDaysBefore),
  });
  const keys = [
    "paymentHoursBefore",
    "confirmHoursBefore",
    "eventDaysBeforeCustomer",
    "eventDaysBeforeHall",
    "balanceDaysBefore",
  ] as const;
  return (
    <SectionForm section="notifications" title={s.sections.notifications} values={() => v}>
      {(err) => (
        <>
          <p className="text-muted-foreground text-sm">{r.hint}</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {keys.map((k) => (
              <Field key={k} id={`set-rem-${k}`} label={r[k]} error={err[k]}>
                <Input dir="ltr" inputMode="numeric" {...bind(k)} />
              </Field>
            ))}
          </div>
        </>
      )}
    </SectionForm>
  );
}

export function EngagementSettingsForm(props: {
  reviewWindowDays: number;
  reviewMaxPhotos: number;
  rescheduleMinDaysBefore: number;
  rescheduleMaxPerBooking: number;
  rescheduleResponseHours: number;
  chatDaysAfterEvent: number;
  chatMaxMessagesPerHour: number;
}) {
  const keys = [
    "reviewWindowDays",
    "reviewMaxPhotos",
    "rescheduleMinDaysBefore",
    "rescheduleMaxPerBooking",
    "rescheduleResponseHours",
    "chatDaysAfterEvent",
    "chatMaxMessagesPerHour",
  ] as const;
  const { v, bind } = useFields(
    Object.fromEntries(keys.map((k) => [k, String(props[k])])) as Record<
      (typeof keys)[number],
      string
    >,
  );
  return (
    <SectionForm section="engagement" title={s.sections.engagement} values={() => v}>
      {(err) => (
        <div className="grid gap-4 sm:grid-cols-2">
          {keys.map((k) => (
            <Field key={k} id={`set-${k}`} label={s.engagement[k]} error={err[k]}>
              <Input inputMode="numeric" dir="ltr" {...bind(k)} />
            </Field>
          ))}
        </div>
      )}
    </SectionForm>
  );
}
