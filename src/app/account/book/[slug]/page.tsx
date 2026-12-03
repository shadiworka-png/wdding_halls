import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, MapPin } from "lucide-react";
import { t } from "@/lib/i18n";
import { isIsoDate, todayIn } from "@/lib/dates";
import { searchHorizon } from "@/lib/halls/search-params";
import { PERIODS } from "@/lib/validation/hall";
import type { PriceRow } from "@/lib/halls/pricing";
import type { PeriodValue } from "@/lib/halls/availability";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { getBookableHall } from "@/server/bookings/queries";
import { PageHeader } from "@/components/layout/page-header";
import { BookingForm } from "@/components/bookings/booking-form";

export const metadata: Metadata = { title: t.booking.requestTitle };

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ date?: string; period?: string }>;
};

export default async function BookHallPage({ params, searchParams }: Props) {
  await requireRole(["CUSTOMER"]);
  const [{ slug }, sp, settings] = await Promise.all([params, searchParams, getSettings()]);
  const hall = await getBookableHall(decodeURIComponent(slug));
  if (!hall) notFound();

  const today = todayIn(settings.timezone);
  const period = (PERIODS as readonly string[]).includes(sp.period ?? "")
    ? (sp.period as PeriodValue)
    : undefined;

  return (
    <>
      <Link
        href={`/halls/${hall.slug}#calendar`}
        className="text-muted-foreground hover:text-foreground mb-4 inline-flex items-center gap-1 text-sm"
      >
        <ChevronRight className="size-4" aria-hidden />
        {hall.name}
      </Link>
      <PageHeader
        title={`${t.booking.requestTitle}: ${hall.name}`}
        subtitle={t.booking.requestSubtitle}
      />
      <p className="text-muted-foreground -mt-6 mb-8 flex items-center gap-1.5 text-sm">
        <MapPin className="size-4" aria-hidden />
        {hall.city}، {hall.area}
      </p>
      <BookingForm
        hall={{ id: hall.id, capacityMax: hall.capacityMax }}
        pricing={hall.pricing as PriceRow[]}
        packages={hall.packages}
        services={hall.services}
        rules={{
          depositPercent: settings.depositPercent,
          weekendDays: settings.weekendDays,
          seasons: settings.seasons,
          currency: settings.currency,
          digits: settings.digits,
          paymentTimeoutHours: settings.paymentTimeoutHours,
        }}
        minDate={today}
        maxDate={searchHorizon(today, settings.calendarMonthsAhead)}
        initial={{ date: isIsoDate(sp.date) ? sp.date : undefined, period }}
      />
    </>
  );
}
