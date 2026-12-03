/**
 * What a hall user may do on one hall (SPEC §2.1, H-14). Pure; the server
 * calls it for every action, the UI only to hide what would be refused.
 *
 *  - HALL_MANAGER on their own hall: everything.
 *  - HALL_STAFF assigned to the hall: view bookings and the calendar, and
 *    block / unblock dates only when the manager granted it. Never
 *    finances, reports, hall data, staff, or booking decisions.
 *  - Anyone else (other managers, customers, admins, suspended users): nothing.
 */
export type HallCapability =
  | "viewBookings"
  | "decideBookings"
  | "cancelBookings"
  | "blockDates"
  | "viewFinances"
  | "recordBalance"
  | "viewReports"
  | "editHall"
  | "manageStaff";

export type HallAccess = { kind: "MANAGER" } | { kind: "STAFF"; canBlockDates: boolean };

type Subject = { id: string; role: string; status: string };

export function hallAccessFor(
  user: Subject | null | undefined,
  hall: { managerId: string },
  staffLink?: { userId: string; canBlockDates: boolean } | null,
): HallAccess | null {
  if (!user || user.status !== "ACTIVE") return null;
  if (user.role === "HALL_MANAGER" && hall.managerId === user.id) return { kind: "MANAGER" };
  if (user.role === "HALL_STAFF" && staffLink && staffLink.userId === user.id)
    return { kind: "STAFF", canBlockDates: staffLink.canBlockDates };
  return null;
}

const STAFF_CAPABILITIES: ReadonlySet<HallCapability> = new Set(["viewBookings"]);

export function can(access: HallAccess | null, capability: HallCapability): boolean {
  if (!access) return false;
  if (access.kind === "MANAGER") return true;
  if (capability === "blockDates") return access.canBlockDates;
  return STAFF_CAPABILITIES.has(capability);
}

/** Dashboard sections a role sees in the navigation. Pages re-check on the server. */
export const DASHBOARD_SECTIONS = [
  { key: "overview", href: "/hall-dashboard", roles: ["HALL_MANAGER", "HALL_STAFF"] },
  { key: "bookings", href: "/hall-dashboard/bookings", roles: ["HALL_MANAGER", "HALL_STAFF"] },
  { key: "calendar", href: "/hall-dashboard/calendar", roles: ["HALL_MANAGER", "HALL_STAFF"] },
  { key: "finances", href: "/hall-dashboard/finances", roles: ["HALL_MANAGER"] },
  { key: "reports", href: "/hall-dashboard/reports", roles: ["HALL_MANAGER"] },
  { key: "reviews", href: "/hall-dashboard/reviews", roles: ["HALL_MANAGER"] },
  { key: "staff", href: "/hall-dashboard/staff", roles: ["HALL_MANAGER"] },
] as const;

export type DashboardSection = (typeof DASHBOARD_SECTIONS)[number]["key"];

export function sectionsFor(role: string) {
  return DASHBOARD_SECTIONS.filter((s) => (s.roles as readonly string[]).includes(role));
}
