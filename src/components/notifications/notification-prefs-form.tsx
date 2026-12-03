"use client";

import * as React from "react";
import { t } from "@/lib/i18n";
import { updateNotificationPrefsAction } from "@/server/notifications/actions";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { FormError } from "@/components/auth/form-error";
import { errorText } from "@/components/auth/use-action-form";

const p = t.notificationPrefs;

function Choice({
  id,
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  id: string;
  label: string;
  hint: string;
  checked: boolean;
  disabled?: boolean;
  onChange?: (v: boolean) => void;
}) {
  return (
    <div className="flex items-start gap-3">
      <input
        id={id}
        type="checkbox"
        className="accent-primary mt-1 size-4"
        checked={checked}
        disabled={disabled}
        aria-describedby={`${id}-hint`}
        onChange={(e) => onChange?.(e.target.checked)}
      />
      <div>
        <label htmlFor={id} className="font-medium">
          {label}
        </label>
        <p id={`${id}-hint`} className="text-muted-foreground text-sm">
          {hint}
        </p>
      </div>
    </div>
  );
}

/** C-16: channel preferences. In-app is always on; email / SMS need an address on the account. */
export function NotificationPrefsForm(props: {
  email: boolean;
  sms: boolean;
  hasEmail: boolean;
  hasPhone: boolean;
}) {
  const [email, setEmail] = React.useState(props.email);
  const [sms, setSms] = React.useState(props.sms);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, start] = React.useTransition();

  return (
    <form
      className="flex flex-col gap-4"
      data-testid="notification-prefs"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const result = await updateNotificationPrefsAction({ email, sms });
          if (result.ok) toast({ title: p.saved, variant: "success" });
          else setError(errorText(result.error) ?? t.errors.generic);
        });
      }}
    >
      <p className="text-muted-foreground text-sm">{p.intro}</p>
      <Choice id="pref-in-app" label={p.inApp} hint={p.inAppHint} checked disabled />
      <Choice
        id="pref-email"
        label={p.email}
        hint={props.hasEmail ? p.emailHint : p.noEmail}
        checked={email}
        onChange={setEmail}
      />
      <Choice
        id="pref-sms"
        label={p.sms}
        hint={props.hasPhone ? p.smsHint : p.noPhone}
        checked={sms}
        onChange={setSms}
      />
      <FormError message={error} />
      <Button type="submit" disabled={pending} className="self-start">
        {pending ? t.profile.saving : t.profile.save}
      </Button>
    </form>
  );
}
