/**
 * Pure role rules shared by middleware (edge) and server code. No I/O here.
 */
export const ROLES = ["CUSTOMER", "HALL_MANAGER", "HALL_STAFF", "ADMIN"] as const;
export type AppRole = (typeof ROLES)[number];
export type AppUserStatus = "ACTIVE" | "SUSPENDED" | "DELETED";

/** Which roles may open each protected area. Order: most specific first. */
export const ROUTE_RULES: ReadonlyArray<{ prefix: string; roles: readonly AppRole[] | "ANY" }> = [
  { prefix: "/admin", roles: ["ADMIN"] },
  // Hall staff never see finances, reports, staff or hall data (SPEC §2.1).
  { prefix: "/hall-dashboard/finances", roles: ["HALL_MANAGER"] },
  { prefix: "/hall-dashboard/reports", roles: ["HALL_MANAGER"] },
  { prefix: "/hall-dashboard/staff", roles: ["HALL_MANAGER"] },
  { prefix: "/hall-dashboard/reviews", roles: ["HALL_MANAGER"] },
  { prefix: "/hall-dashboard/halls", roles: ["HALL_MANAGER"] },
  { prefix: "/hall-dashboard", roles: ["HALL_MANAGER", "HALL_STAFF"] },
  { prefix: "/account", roles: ["CUSTOMER"] },
  { prefix: "/profile", roles: "ANY" },
];

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** Roles required for a path, "ANY" for any signed-in user, or null if public. */
export function requiredRolesForPath(pathname: string): readonly AppRole[] | "ANY" | null {
  const rule = ROUTE_RULES.find((r) => matchesPrefix(pathname, r.prefix));
  return rule ? rule.roles : null;
}

/** The home dashboard of each role. */
export function dashboardPathFor(role: AppRole): string {
  switch (role) {
    case "ADMIN":
      return "/admin";
    case "HALL_MANAGER":
    case "HALL_STAFF":
      return "/hall-dashboard";
    case "CUSTOMER":
      return "/account";
  }
}

export type AccessSubject = { role: AppRole; status: AppUserStatus } | null | undefined;
export type AccessResult =
  { ok: true } | { ok: false; reason: "UNAUTHENTICATED" | "FORBIDDEN" | "SUSPENDED" };

/** Decides whether a user may act with one of the allowed roles. */
export function checkAccess(
  user: AccessSubject,
  allowed: readonly AppRole[] | "ANY",
): AccessResult {
  if (!user) return { ok: false, reason: "UNAUTHENTICATED" };
  // A suspended or closed (DELETED) account can do nothing, whatever its role.
  if (user.status !== "ACTIVE") return { ok: false, reason: "SUSPENDED" };
  if (allowed === "ANY" || allowed.includes(user.role)) return { ok: true };
  return { ok: false, reason: "FORBIDDEN" };
}

/** Only allows same-origin relative paths as post-login redirects. */
export function safeCallbackUrl(url: string | null | undefined): string | null {
  if (!url || !url.startsWith("/") || url.startsWith("//") || url.startsWith("/\\")) return null;
  return url;
}
