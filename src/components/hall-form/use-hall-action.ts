"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { FieldValues, Path, UseFormSetError } from "react-hook-form";
import { t } from "@/lib/i18n";
import type { HallActionResult } from "@/server/halls/actions";
import { errorText } from "@/components/auth/use-action-form";

function isRedirect(e: unknown) {
  return (
    !!e &&
    typeof e === "object" &&
    "digest" in e &&
    String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")
  );
}

/**
 * Runs a hall server action: maps field errors onto the form, shows a form
 * error or a success notice, then navigates (`next`) or refreshes the page.
 */
export function useHallAction<T extends FieldValues = FieldValues>(setError?: UseFormSetError<T>) {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [formError, setFormError] = React.useState<string | null>(null);
  const [notice, setNotice] = React.useState<string | null>(null);

  function run(
    action: () => Promise<HallActionResult>,
    opts: { next?: string; onOk?: (r: HallActionResult & { ok: true }) => void } = {},
  ) {
    setFormError(null);
    setNotice(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) {
          opts.onOk?.(result);
          if (result.needsReview) {
            setNotice(t.hallForm.savedPending);
            router.refresh();
          } else if (opts.next) {
            router.push(opts.next);
          } else {
            setNotice(t.hallForm.saved);
            router.refresh();
          }
          return;
        }
        let mapped = false;
        if (setError) {
          for (const [field, key] of Object.entries(result.fieldErrors ?? {})) {
            if (field === "form") continue;
            setError(field as Path<T>, { message: key });
            mapped = true;
          }
        }
        if (!mapped) setFormError(errorText(result.error) ?? t.errors.generic);
      } catch (e) {
        if (isRedirect(e)) throw e;
        setFormError(t.errors.generic);
      }
    });
  }

  return { run, pending, formError, notice, setFormError };
}
