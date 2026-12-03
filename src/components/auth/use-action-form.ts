"use client";

import * as React from "react";
import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { t } from "@/lib/i18n";
import type { ActionResult } from "@/server/auth/actions";

/** Message text for an error key coming from Zod or a server action. */
export function errorText(key?: string): string | undefined {
  if (!key) return undefined;
  return (t.errors as Record<string, string>)[key] ?? t.errors.generic;
}

/** Runs a server action and maps its errors onto the form. */
export function useActionForm<T extends FieldValues>(setError: UseFormSetError<T>) {
  const [formError, setFormError] = React.useState<string | null>(null);
  const [pending, startTransition] = React.useTransition();

  function run(action: () => Promise<ActionResult | void>, onOk?: () => void) {
    setFormError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result || result.ok) {
          onOk?.();
          return;
        }
        let mapped = false;
        for (const [field, key] of Object.entries(result.fieldErrors ?? {})) {
          setError(field as Path<T>, { message: key });
          mapped = true;
        }
        if (!mapped) setFormError(errorText(result.error) ?? t.errors.generic);
      } catch (e) {
        // redirect() from a server action surfaces as a thrown navigation signal; let Next handle it.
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

  return { run, pending, formError };
}
