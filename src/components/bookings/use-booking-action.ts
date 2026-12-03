"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { t } from "@/lib/i18n";
import { errorText } from "@/components/auth/use-action-form";
import type { BookingActionResult } from "@/server/bookings/actions";

function isRedirect(e: unknown) {
  return (
    !!e &&
    typeof e === "object" &&
    "digest" in e &&
    String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")
  );
}

/** Runs a booking server action: shows its error, or refreshes the page on success. */
export function useBookingAction() {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [formError, setFormError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  function run(action: () => Promise<BookingActionResult>, onOk?: () => void) {
    setFormError(null);
    setFieldErrors({});
    startTransition(async () => {
      try {
        const result = await action();
        if (result.ok) {
          onOk?.();
          router.refresh();
          return;
        }
        const fields = Object.fromEntries(
          Object.entries(result.fieldErrors ?? {}).map(([k, v]) => [k, errorText(v)!]),
        );
        setFieldErrors(fields);
        setFormError(errorText(result.error) ?? t.errors.generic);
      } catch (e) {
        if (isRedirect(e)) throw e;
        setFormError(t.errors.generic);
      }
    });
  }

  return { run, pending, formError, fieldErrors };
}
