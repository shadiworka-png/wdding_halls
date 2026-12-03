"use client";

import { t } from "@/lib/i18n";
import { submitHallAction } from "@/server/halls/actions";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/auth/form-error";
import { useHallAction } from "./use-hall-action";

export function SubmitHallButton({
  hallId,
  disabled,
  resubmit,
}: {
  hallId: string;
  disabled: boolean;
  resubmit: boolean;
}) {
  const { run, pending, formError } = useHallAction();
  return (
    <div className="flex flex-col gap-3">
      <Button
        type="button"
        size="lg"
        disabled={disabled || pending}
        onClick={() => run(() => submitHallAction(hallId))}
      >
        {pending ? t.hallForm.submitting : resubmit ? t.hallForm.resubmit : t.hallForm.submit}
      </Button>
      <FormError message={formError} />
    </div>
  );
}
