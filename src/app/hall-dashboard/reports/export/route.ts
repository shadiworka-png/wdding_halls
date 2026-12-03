import { NextResponse, type NextRequest } from "next/server";
import { t } from "@/lib/i18n";
import { todayIn, toIsoDate } from "@/lib/dates";
import { minorToDecimal, toCsv } from "@/lib/hall-dashboard/csv";
import { checkAccess } from "@/server/auth/roles";
import { getCurrentUser } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { listDashboardHalls } from "@/server/hall-dashboard/access";
import { getHallFinances } from "@/server/hall-dashboard/finance";
import { getHallReport } from "@/server/hall-dashboard/reports";

export const dynamic = "force-dynamic";

/**
 * H-12 export: the yearly report or the finance table as CSV (opens in
 * Excel). Managers only, own halls only; checked here on the server.
 */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  const access = checkAccess(user, ["HALL_MANAGER"]);
  if (!access.ok)
    return new NextResponse(null, { status: access.reason === "UNAUTHENTICATED" ? 401 : 403 });

  const settings = await getSettings();
  const params = req.nextUrl.searchParams;
  const halls = await listDashboardHalls(user!);
  const hall = halls.find((h) => h.id === params.get("hall"));
  const r = t.hallDashboard.reports;
  const f = t.hallDashboard.finances;
  let rows: (string | number)[][];
  let name: string;

  if (params.get("type") === "finances") {
    const { rows: list } = await getHallFinances(user!, { hallId: hall?.id }, settings);
    name = `finances-${todayIn(settings.timezone)}`;
    rows = [
      [
        f.col.booking,
        f.col.hall,
        f.col.date,
        t.booking.period,
        f.col.status,
        f.col.total,
        f.col.deposit,
        f.col.refunded,
        f.col.commission,
        f.col.hallShare,
        f.col.payout,
        f.col.balance,
        f.col.balanceStatus,
      ],
      ...list.map((x) => [
        x.code,
        x.hall.name,
        toIsoDate(x.date),
        t.period[x.period],
        t.booking.status[x.status],
        minorToDecimal(x.total),
        minorToDecimal(x.finance.depositPaid),
        minorToDecimal(x.finance.refunded),
        minorToDecimal(x.finance.commission),
        minorToDecimal(x.finance.hallShare),
        t.hallDashboard.payoutState[x.finance.payoutState],
        minorToDecimal(x.finance.balanceAmount),
        t.hallDashboard.balanceState[x.finance.balanceState],
      ]),
    ];
  } else {
    const currentYear = Number(todayIn(settings.timezone).slice(0, 4));
    const y = Number(params.get("year"));
    const year = Number.isInteger(y) && y >= 2000 && y <= 2200 ? y : currentYear;
    const report = await getHallReport(user!, { year, hallId: hall?.id });
    name = `report-${year}`;
    rows = [
      [`${r.year}: ${year}`, `${r.hall}: ${hall?.name ?? r.allHalls}`, settings.currency],
      [],
      [r.month, r.bookings, r.bookedDays, r.occupancy, r.revenue, r.cancelled],
      ...report.months.map((m) => [
        `${year}-${String(m.month).padStart(2, "0")}`,
        m.bookings,
        m.bookedDays,
        m.occupancy,
        minorToDecimal(m.revenue),
        m.cancelled,
      ]),
      [
        r.total,
        report.totals.bookings,
        report.totals.bookedDays,
        report.totals.occupancy,
        minorToDecimal(report.totals.revenue),
        report.totals.cancelled,
      ],
      [],
      [r.topPackages],
      [r.package, r.bookings, r.revenue],
      ...report.topPackages.map((p) => [p.name, p.bookings, minorToDecimal(p.revenue)]),
      [],
      [r.cancellations],
      [r.reason, r.count],
      ...(Object.keys(r.cancelReasons) as (keyof typeof r.cancelReasons)[]).map((k) => [
        r.cancelReasons[k],
        report.cancellations[k],
      ]),
    ];
  }

  return new NextResponse(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="munasaba-${name}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
