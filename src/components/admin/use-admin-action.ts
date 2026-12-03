"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { fmt, t } from "@/lib/i18n";
import { errorText } from "@/components/auth/use-action-form";

type Result =
  | { ok: true }
  | { ok: false; error: string; fieldErrors?: Record<string, string>; detail?: string };

/** Runs an admin (or booking) server action: shows its errors, or refreshes the page on success. */
export function useAdminAction() {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [formError, setFormError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [done, setDone] = React.useState(false);

  function run(action: () => Promise<Result>, onOk?: () => void) {
    setFormError(null);
    setFieldErrors({});
    setDone(false);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) {
          setDone(true);
          onOk?.();
          router.refresh();
          return;
        }
        const fields = Object.fromEntries(
          Object.entries(result.fieldErrors ?? {}).map(([k, v]) => [
            k,
            fmt(errorText(v)!, { detail: result.detail ?? "" }),
          ]),
        );
        setFieldErrors(fields);
        const message = errorText(result.error) ?? t.errors.generic;
        setFormError(
          Object.keys(fields).length > 0 && result.error === "validation"
            ? t.errors.validation
            : fmt(message, { detail: result.detail ?? "" }),
        );
      } catch (e) {
        if (
          e &&
          typeof e === "object" &&
          "digest" in e &&
          String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")
        )
          throw e;
        setFormError(t.errors.generic);
      }
    });
  }

  function reset() {
    setFormError(null);
    setFieldErrors({});
    setDone(false);
  }

  return { run, pending, formError, fieldErrors, done, reset };
}
