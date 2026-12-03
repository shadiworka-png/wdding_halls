"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { t } from "@/lib/i18n";
import { errorText } from "@/components/auth/use-action-form";
import type { EngagementActionResult } from "@/server/engagement/actions";

/** Runs a Phase 8 server action: shows its error, or refreshes the page on success. */
export function useEngagementAction() {
  const router = useRouter();
  const [pending, startTransition] = React.useTransition();
  const [formError, setFormError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  function run(action: () => Promise<EngagementActionResult>, onOk?: () => void) {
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
        setFieldErrors(
          Object.fromEntries(
            Object.entries(result.fieldErrors ?? {}).map(([k, v]) => [k, errorText(v)!]),
          ),
        );
        setFormError(errorText(result.error) ?? t.errors.generic);
      } catch {
        setFormError(t.errors.generic);
      }
    });
  }

  return { run, pending, formError, fieldErrors, setFormError };
}
