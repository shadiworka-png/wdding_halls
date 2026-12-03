"use client";

import { CreditCard } from "lucide-react";
import { t } from "@/lib/i18n";
import { payDepositAction } from "@/server/bookings/actions";
import { Button } from "@/components/ui/button";
import { FormError } from "@/components/auth/form-error";
import { useBookingAction } from "./use-booking-action";

export function PayButton({ bookingId, label }: { bookingId: string; label: string }) {
  const { run, pending, formError } = useBookingAction();
  return (
    <div className="flex flex-col gap-2">
      <Button size="lg" disabled={pending} onClick={() => run(() => payDepositAction(bookingId))}>
        <CreditCard aria-hidden />
        {pending ? t.booking.paying : label}
      </Button>
      <FormError message={formError} />
    </div>
  );
}
