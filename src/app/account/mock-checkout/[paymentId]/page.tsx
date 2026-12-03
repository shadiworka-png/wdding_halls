import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FlaskConical } from "lucide-react";
import { t } from "@/lib/i18n";
import { prisma } from "@/lib/prisma";
import { formatMoney } from "@/lib/format";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { Card } from "@/components/ui/card";
import { MockCheckoutButtons } from "@/components/bookings/mock-checkout-buttons";

export const metadata: Metadata = { title: t.mockCheckout.title, robots: { index: false } };
export const dynamic = "force-dynamic";

/**
 * Development stand-in for a payment gateway's hosted checkout. Exists only
 * with PAYMENT_PROVIDER=mock; no card details are ever entered here.
 */
export default async function MockCheckoutPage({
  params,
}: {
  params: Promise<{ paymentId: string }>;
}) {
  if ((process.env.PAYMENT_PROVIDER ?? "mock") !== "mock") notFound();
  const user = await requireRole(["CUSTOMER"]);
  const { paymentId } = await params;
  const settings = await getSettings();
  const txn = await prisma.transaction.findFirst({
    where: { gatewayRef: paymentId, type: "DEPOSIT", booking: { customerId: user.id } },
    include: { booking: { select: { code: true, hall: { select: { name: true } } } } },
  });
  if (!txn?.booking) notFound();

  return (
    <div className="mx-auto flex max-w-md flex-col gap-6">
      <Card className="flex flex-col gap-5 p-8">
        <div className="flex items-center gap-3">
          <FlaskConical className="text-primary size-6" aria-hidden />
          <h1 className="text-2xl font-bold">{t.mockCheckout.title}</h1>
        </div>
        <p className="bg-status-pending-soft text-status-pending rounded-md p-3 text-sm">
          {t.mockCheckout.notice}
        </p>
        <dl className="flex flex-col gap-2">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{t.booking.code}</dt>
            <dd className="font-medium">{txn.booking.code}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{t.booking.hall}</dt>
            <dd className="font-medium">{txn.booking.hall.name}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{t.mockCheckout.amount}</dt>
            <dd className="text-primary text-xl font-bold">
              {formatMoney(txn.amount, txn.currency, settings.digits)}
            </dd>
          </div>
        </dl>
        {txn.status === "PENDING" ? (
          <MockCheckoutButtons paymentId={paymentId} />
        ) : (
          <p className="text-muted-foreground">{t.mockCheckout.done}</p>
        )}
        <Link
          href={`/account/bookings/${txn.booking.code}`}
          className="text-primary text-sm hover:underline"
        >
          {t.mockCheckout.back}
        </Link>
      </Card>
    </div>
  );
}
