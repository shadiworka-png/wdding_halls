"use client";

import * as React from "react";
import { Landmark, Upload } from "lucide-react";
import { fmt, t } from "@/lib/i18n";
import { uploadBankReceiptAction } from "@/server/bookings/actions";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { FormError } from "@/components/auth/form-error";
import { useBookingAction } from "./use-booking-action";

/** C-08: pay the deposit by bank transfer to the platform and upload the receipt. */
export function BankTransferCard({
  bookingId,
  code,
  amount,
  bank,
  maxMb,
  rejectedBefore,
}: {
  bookingId: string;
  code: string;
  amount: string;
  bank: { bankName: string; accountName: string; iban: string };
  maxMb: number;
  rejectedBefore: boolean;
}) {
  const { run, pending, formError } = useBookingAction();
  const [file, setFile] = React.useState<File | null>(null);
  const b = t.bankTransfer;
  return (
    <Card className="flex flex-col gap-4 p-6" data-testid="bank-transfer">
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        <Landmark className="text-primary size-5" aria-hidden />
        {b.title}
      </h2>
      <p>{fmt(b.intro, { amount, code })}</p>
      <dl className="bg-muted/50 grid gap-2 rounded-md p-4 text-sm sm:grid-cols-3">
        <div>
          <dt className="text-muted-foreground">{b.bankName}</dt>
          <dd className="font-medium">{bank.bankName}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{b.accountName}</dt>
          <dd className="font-medium">{bank.accountName}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">{b.iban}</dt>
          <dd className="font-mono font-medium" dir="ltr">
            {bank.iban}
          </dd>
        </div>
      </dl>
      {rejectedBefore && <p className="text-status-pending text-sm">{b.rejectedBefore}</p>}
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!file) return;
          const form = new FormData();
          form.set("file", file);
          run(() => uploadBankReceiptAction(bookingId, form));
        }}
      >
        <Field id="receipt-file" label={fmt(b.file, { size: maxMb })} className="min-w-64 flex-1">
          <Input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            required
            className="pt-2"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </Field>
        <Button type="submit" variant="outline" disabled={pending || !file}>
          <Upload aria-hidden />
          {pending ? b.uploading : b.upload}
        </Button>
      </form>
      <FormError message={formError} />
    </Card>
  );
}
