"use client";

import * as React from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { t } from "@/lib/i18n";
import { nameSchema, otpCodeSchema, phoneSchema } from "@/lib/validation/auth";
import { requestOtpAction, signInWithOtpAction } from "@/server/auth/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormError } from "./form-error";
import { errorText, useActionForm } from "./use-action-form";

function phoneStep(mode: "signin" | "signup") {
  return z.object({ phone: phoneSchema, name: z.string().optional() }).superRefine((v, ctx) => {
    if (mode !== "signup") return;
    const r = nameSchema.safeParse(v.name ?? "");
    if (!r.success)
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["name"],
        message: r.error.issues[0]?.message ?? "required",
      });
  });
}
const codeStep = z.object({ code: otpCodeSchema });

/**
 * Phone + OTP. mode "signin" signs into an existing account; mode "signup"
 * also asks for a name and creates a CUSTOMER account after verification.
 */
export function OtpForm({
  mode,
  callbackUrl,
}: {
  mode: "signin" | "signup";
  callbackUrl?: string;
}) {
  const [sentTo, setSentTo] = React.useState<{ phone: string; name?: string } | null>(null);

  const first = useForm<
    z.input<ReturnType<typeof phoneStep>>,
    unknown,
    z.output<ReturnType<typeof phoneStep>>
  >({
    resolver: zodResolver(phoneStep(mode)),
  });
  const second = useForm<z.input<typeof codeStep>>({ resolver: zodResolver(codeStep) });
  const sender = useActionForm(first.setError);
  const verifier = useActionForm(second.setError);

  function send(values: { phone: string; name?: string }) {
    sender.run(
      () => requestOtpAction({ phone: values.phone }),
      () => setSentTo(values),
    );
  }

  if (!sentTo) {
    const e = first.formState.errors;
    return (
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={first.handleSubmit((v) => send(v))}
      >
        {mode === "signup" && (
          <Field id="otp-name" label={t.auth.name} error={errorText(e.name?.message)}>
            <Input autoComplete="name" {...first.register("name")} />
          </Field>
        )}
        <Field id="otp-phone" label={t.auth.phone} error={errorText(e.phone?.message)}>
          <Input
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            dir="ltr"
            className="text-end"
            placeholder={t.auth.phonePlaceholder}
            {...first.register("phone")}
          />
        </Field>
        <FormError message={sender.formError} />
        <Button type="submit" disabled={sender.pending}>
          {sender.pending ? t.auth.sending : t.auth.sendCode}
        </Button>
        {process.env.NODE_ENV !== "production" && (
          <p className="text-muted-foreground text-xs">{t.auth.devOtpNote}</p>
        )}
      </form>
    );
  }

  const e = second.formState.errors;
  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={second.handleSubmit((v) =>
        verifier.run(() =>
          signInWithOtpAction(
            {
              phone: sentTo.phone,
              code: v.code,
              name: mode === "signup" ? sentTo.name : undefined,
            },
            callbackUrl,
          ),
        ),
      )}
    >
      <p className="text-muted-foreground text-sm">
        {t.auth.otpHint}{" "}
        <bdi dir="ltr" className="text-foreground font-medium">
          {sentTo.phone}
        </bdi>
      </p>
      <Field id="otp-code" label={t.auth.otpCode} error={errorText(e.code?.message)}>
        <Input
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          dir="ltr"
          className="text-center text-xl tracking-[0.5em]"
          {...second.register("code")}
        />
      </Field>
      <FormError message={verifier.formError ?? sender.formError} />
      <Button type="submit" disabled={verifier.pending}>
        {verifier.pending ? t.auth.signingIn : t.auth.verify}
      </Button>
      <div className="flex justify-between gap-2">
        <Button type="button" variant="link" size="sm" onClick={() => setSentTo(null)}>
          {t.auth.changePhone}
        </Button>
        <Button
          type="button"
          variant="link"
          size="sm"
          disabled={sender.pending}
          onClick={() => send(sentTo)}
        >
          {t.auth.resendCode}
        </Button>
      </div>
    </form>
  );
}
