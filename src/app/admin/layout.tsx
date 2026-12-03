import { t } from "@/lib/i18n";
import { requireRole } from "@/server/auth/session";
import { DashboardNav } from "@/components/hall-dashboard/dashboard-nav";

const SECTIONS = [
  ["/admin", "overview"],
  ["/admin/halls", "halls"],
  ["/admin/bookings", "bookings"],
  ["/admin/payments", "payments"],
  ["/admin/payouts", "payouts"],
  ["/admin/refunds", "refunds"],
  ["/admin/transactions", "transactions"],
  ["/admin/disputes", "disputes"],
  ["/admin/reviews", "reviews"],
  ["/admin/users", "users"],
  ["/admin/reports", "reports"],
  ["/admin/settings", "settings"],
  ["/admin/content", "content"],
  ["/admin/announcements", "announcements"],
  ["/admin/audit", "audit"],
] as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireRole(["ADMIN"]);
  const items = SECTIONS.map(([href, key]) => ({ href, label: t.admin.nav[key] }));
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 print:max-w-none print:p-0">
      <DashboardNav label={t.admin.nav.label} items={items} root="/admin" rootAlso={[]} />
      {children}
    </div>
  );
}
