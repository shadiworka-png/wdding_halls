import { NextResponse, type NextRequest } from "next/server";
import { t } from "@/lib/i18n";
import { todayIn } from "@/lib/dates";
import { minorToDecimal, toCsv } from "@/lib/hall-dashboard/csv";
import { checkAccess } from "@/server/auth/roles";
import { getCurrentUser } from "@/server/auth/session";
import { getSettings } from "@/server/settings";
import { getPlatformReport } from "@/server/admin/reports";

export const dynamic = "force-dynamic";

/** A-10 export: the platform report as CSV (opens in Excel). Admins only. */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  const access = checkAccess(user, ["ADMIN"]);
  if (!access.ok)
    return new NextResponse(null, { status: access.reason === "UNAUTHENTICATED" ? 401 : 403 });
  const settings = await getSettings();
  const currentYear = Number(todayIn(settings.timezone).slice(0, 4));
  const asked = Number(req.nextUrl.searchParams.get("year"));
  const year =
    Number.isInteger(asked) && asked >= 2000 && asked <= currentYear + 2 ? asked : currentYear;
  const report = await getPlatformReport(user!, year, settings);
  const r = t.admin.reports;
  const rows: (string | number)[][] = [
    [
      r.month,
      r.requests,
      `${r.bookingValue} (${settings.currency})`,
      `${r.deposits} (${settings.currency})`,
      `${r.refunds} (${settings.currency})`,
      `${r.commission} (${settings.currency})`,
      `${r.payouts} (${settings.currency})`,
      r.newCustomers,
      r.newManagers,
    ],
    ...report.months.map((m) => [
      `${year}-${String(m.month).padStart(2, "0")}`,
      m.requests,
      minorToDecimal(m.bookingValue),
      minorToDecimal(m.deposits),
      minorToDecimal(m.refunds),
      minorToDecimal(m.commission),
      minorToDecimal(m.payouts),
      m.newCustomers,
      m.newManagers,
    ]),
    [
      r.total,
      report.totals.requests,
      minorToDecimal(report.totals.bookingValue),
      minorToDecimal(report.totals.deposits),
      minorToDecimal(report.totals.refunds),
      minorToDecimal(report.totals.commission),
      minorToDecimal(report.totals.payouts),
      report.totals.newCustomers,
      report.totals.newManagers,
    ],
  ];
  return new NextResponse(toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="munasaba-report-${year}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
