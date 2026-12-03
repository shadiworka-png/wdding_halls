import { t } from "@/lib/i18n";
import { formatDay, type DigitStyle } from "@/lib/format";
import type { PeriodValue } from "@/lib/halls/availability";

/** Event date (Gregorian, Hijri underneath) and period. */
export function BookingWhen({
  date,
  period,
  digits,
}: {
  date: Date;
  period: PeriodValue;
  digits: DigitStyle;
}) {
  return (
    <span className="flex flex-col">
      <span>
        {formatDay(
          date,
          { weekday: "short", day: "numeric", month: "short", year: "numeric" },
          digits,
        )}{" "}
        · {t.period[period]}
      </span>
      <span className="text-muted-foreground text-xs">
        {formatDay(date, { dateStyle: "medium" }, digits, "islamic-umalqura")}
      </span>
    </span>
  );
}

/** Date and time in the platform time zone (deadlines, records). */
export function formatDateTime(d: Date, digits: DigitStyle, timeZone: string) {
  return new Intl.DateTimeFormat(`ar-u-nu-${digits}`, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(d);
}
