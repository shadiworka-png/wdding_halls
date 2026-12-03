import { describe, expect, it } from "vitest";
import {
  checkAccess,
  dashboardPathFor,
  requiredRolesForPath,
  safeCallbackUrl,
  ROLES,
} from "./roles";

describe("requiredRolesForPath", () => {
  it("maps each dashboard to its roles", () => {
    expect(requiredRolesForPath("/admin")).toEqual(["ADMIN"]);
    expect(requiredRolesForPath("/admin/halls/123")).toEqual(["ADMIN"]);
    expect(requiredRolesForPath("/hall-dashboard")).toEqual(["HALL_MANAGER", "HALL_STAFF"]);
    expect(requiredRolesForPath("/account/bookings")).toEqual(["CUSTOMER"]);
    expect(requiredRolesForPath("/profile")).toBe("ANY");
  });

  it("keeps hall finances, reports, staff and hall data for managers only", () => {
    for (const path of [
      "/hall-dashboard/finances",
      "/hall-dashboard/reports",
      "/hall-dashboard/reports/export",
      "/hall-dashboard/staff",
      "/hall-dashboard/halls/abc/catalog",
    ])
      expect(requiredRolesForPath(path)).toEqual(["HALL_MANAGER"]);
    for (const path of [
      "/hall-dashboard/bookings",
      "/hall-dashboard/bookings/MN-ABC",
      "/hall-dashboard/calendar",
    ])
      expect(requiredRolesForPath(path)).toEqual(["HALL_MANAGER", "HALL_STAFF"]);
  });

  it("treats other paths as public and does not match look-alike prefixes", () => {
    expect(requiredRolesForPath("/")).toBeNull();
    expect(requiredRolesForPath("/halls")).toBeNull();
    expect(requiredRolesForPath("/administrator")).toBeNull();
    expect(requiredRolesForPath("/accounts")).toBeNull();
  });
});

describe("checkAccess", () => {
  it("rejects anonymous users", () => {
    expect(checkAccess(null, ["ADMIN"])).toEqual({ ok: false, reason: "UNAUTHENTICATED" });
    expect(checkAccess(undefined, "ANY")).toEqual({ ok: false, reason: "UNAUTHENTICATED" });
  });

  it("rejects suspended users even for their own area", () => {
    expect(checkAccess({ role: "ADMIN", status: "SUSPENDED" }, ["ADMIN"])).toEqual({
      ok: false,
      reason: "SUSPENDED",
    });
  });

  it("allows only the listed roles", () => {
    const matrix: Record<string, string> = {
      "/admin": "ADMIN",
      "/account": "CUSTOMER",
    };
    for (const [path, owner] of Object.entries(matrix)) {
      const required = requiredRolesForPath(path)!;
      for (const role of ROLES) {
        const result = checkAccess({ role, status: "ACTIVE" }, required);
        expect(result.ok, `${role} on ${path}`).toBe(role === owner);
      }
    }
    for (const role of ROLES) {
      const ok = checkAccess(
        { role, status: "ACTIVE" },
        requiredRolesForPath("/hall-dashboard")!,
      ).ok;
      expect(ok, role).toBe(role === "HALL_MANAGER" || role === "HALL_STAFF");
    }
  });

  it('allows any active user for "ANY"', () => {
    for (const role of ROLES) expect(checkAccess({ role, status: "ACTIVE" }, "ANY").ok).toBe(true);
  });
});

describe("dashboardPathFor", () => {
  it("sends each role to its own dashboard", () => {
    expect(dashboardPathFor("ADMIN")).toBe("/admin");
    expect(dashboardPathFor("HALL_MANAGER")).toBe("/hall-dashboard");
    expect(dashboardPathFor("HALL_STAFF")).toBe("/hall-dashboard");
    expect(dashboardPathFor("CUSTOMER")).toBe("/account");
  });
});

describe("safeCallbackUrl", () => {
  it("accepts same-site paths only", () => {
    expect(safeCallbackUrl("/account?x=1")).toBe("/account?x=1");
    expect(safeCallbackUrl("https://evil.example")).toBeNull();
    expect(safeCallbackUrl("//evil.example")).toBeNull();
    expect(safeCallbackUrl("/\\evil.example")).toBeNull();
    expect(safeCallbackUrl(undefined)).toBeNull();
  });
});
