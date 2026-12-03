"use client";

import { t } from "@/lib/i18n";
import { mockCheckoutAction } from "@/server/bookings/actions";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/auth/form-error";
import { useBookingAction } from "./use-booking-action";

export function MockCheckoutButtons({ paymentId }: { paymentId: string }) {
  const { run, pending, formError } = useBookingAction();
  return (
    <div className="flex flex-col gap-3">
      <Button
        size="lg"
        disabled={pending}
        onClick={() => run(() => mockCheckoutAction({ paymentId, outcome: "SUCCEEDED" }))}
      >
        {pending ? t.mockCheckout.processing : t.mockCheckout.pay}
      </Button>
      <Button
        variant="outline"
        disabled={pending}
        onClick={() => run(() => mockCheckoutAction({ paymentId, outcome: "FAILED" }))}
      >
        {t.mockCheckout.fail}
      </Button>
      <FormError message={formError} />
    </div>
  );
}
