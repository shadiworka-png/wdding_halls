import { t } from "@/lib/i18n";
import { sectionsFor } from "@/lib/hall-dashboard/permissions";
import { requireRole } from "@/server/auth/session";
import { DashboardNav } from "@/components/hall-dashboard/dashboard-nav";

export default async function HallDashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await requireRole(["HALL_MANAGER", "HALL_STAFF"]);
  const items = sectionsFor(user.role).map((s) => ({
    href: s.href,
    label: t.hallDashboard.nav[s.key],
  }));
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 print:max-w-none print:p-0">
      <DashboardNav label={t.hallDashboard.nav.label} items={items} />
      {children}
    </div>
  );
}
