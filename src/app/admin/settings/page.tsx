import type { Metadata } from "next";
import { t } from "@/lib/i18n";
import { requireRole } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { PageHeader } from "@/components/layout/page-header";
import {
  BankSettingsForm,
  BookingRulesForm,
  CalendarSettingsForm,
  CancellationForm,
  MoneySettingsForm,
  PlacesForm,
  ReminderSettingsForm,
  EngagementSettingsForm,
} from "@/components/admin/settings-forms";

export const metadata: Metadata = { title: t.admin.settings.title };
export const dynamic = "force-dynamic";

/** A-06: platform settings. Saved per section, validated and audited on the server. */
export default async function AdminSettingsPage() {
  await requireRole(["ADMIN"]);
  const s = await getSettings();
  return (
    <>
      <PageHeader title={t.admin.settings.title} subtitle={t.admin.settings.subtitle} />
      <div className="flex flex-col gap-6">
        <MoneySettingsForm
          depositPercent={s.depositPercent}
          commissionPercent={s.commissionPercent}
          payoutTiming={s.payoutTiming}
          currency={s.currency}
        />
        <BookingRulesForm
          paymentTimeoutHours={s.paymentTimeoutHours}
          confirmTimeoutHours={s.confirmTimeoutHours}
          maxUnpaidHoldsPerCustomer={s.maxUnpaidHoldsPerCustomer}
          calendarMonthsAhead={s.calendarMonthsAhead}
        />
        <CancellationForm
          cancellationTiers={s.cancellationTiers}
          hallOrPlatformCancellationRefundPercent={s.hallOrPlatformCancellationRefundPercent}
        />
        <CalendarSettingsForm weekendDays={s.weekendDays} seasons={s.seasons} />
        <BankSettingsForm {...s.bankTransfer} />
        <PlacesForm cities={s.cities} amenities={s.amenities} />
        <ReminderSettingsForm {...s.notificationReminders} />
        <EngagementSettingsForm
          reviewWindowDays={s.reviewWindowDays}
          reviewMaxPhotos={s.reviewMaxPhotos}
          rescheduleMinDaysBefore={s.rescheduleMinDaysBefore}
          rescheduleMaxPerBooking={s.rescheduleMaxPerBooking}
          rescheduleResponseHours={s.rescheduleResponseHours}
          chatDaysAfterEvent={s.chatDaysAfterEvent}
          chatMaxMessagesPerHour={s.chatMaxMessagesPerHour}
        />
      </div>
    </>
  );
}
