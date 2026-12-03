"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { t } from "@/lib/i18n";
import { errorText } from "@/components/auth/use-action-form";
import type { DashboardActionResult } from "@/server/hall-dashboard/actions";

/** Runs a dashboard server action: shows its errors, or refreshes the page on success. */
export function useDashboardAction() {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [formError, setFormError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  function run(action: () => Promise<DashboardActionResult>, onOk?: () => void) {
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
        setFormError(
          Object.keys(fields).length > 0
            ? t.errors.validation
            : (errorText(result.error) ?? t.errors.generic),
        );
      } catch {
        setFormError(t.errors.generic);
      }
    });
  }

  function reset() {
    setFormError(null);
    setFieldErrors({});
  }

  return { run, pending, formError, fieldErrors, reset };
}
