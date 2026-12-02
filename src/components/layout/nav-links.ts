import { t } from "@/lib/i18n";
import { dashboardPathFor, type AppRole } from "@/server/auth/roles";

export type NavLink = { href: string; label: string };

export const publicLinks: NavLink[] = [
  { href: "/", label: t.nav.home },
  { href: "/halls", label: t.nav.halls },
];

export function dashboardLink(role: AppRole): NavLink {
  const href = dashboardPathFor(role);
  const label =
    role === "ADMIN" ? t.nav.admin : role === "CUSTOMER" ? t.nav.myAccount : t.nav.hallDashboard;
  return { href, label };
}
