import { describe, expect, it } from "vitest";
import {
  HALL_ACTIONS,
  HALL_STATUSES,
  adminActionsFor,
  hasBeenApproved,
  isPublicStatus,
  managerCanEdit,
  nextHallStatus,
  type HallAction,
  type HallStatusValue,
} from "./status";

describe("hall status machine", () => {
  const allowed: [HallStatusValue, HallAction, string, HallStatusValue][] = [
    ["DRAFT", "SUBMIT", "HALL_MANAGER", "UNDER_REVIEW"],
    ["NEEDS_CHANGES", "SUBMIT", "HALL_MANAGER", "UNDER_REVIEW"],
    ["UNDER_REVIEW", "APPROVE", "ADMIN", "APPROVED"],
    ["UNDER_REVIEW", "REJECT", "ADMIN", "REJECTED"],
    ["UNDER_REVIEW", "REQUEST_CHANGES", "ADMIN", "NEEDS_CHANGES"],
    ["APPROVED", "SUSPEND", "ADMIN", "SUSPENDED"],
    ["HIDDEN", "SUSPEND", "ADMIN", "SUSPENDED"],
    ["APPROVED", "HIDE", "ADMIN", "HIDDEN"],
    ["SUSPENDED", "REACTIVATE", "ADMIN", "APPROVED"],
    ["HIDDEN", "REACTIVATE", "ADMIN", "APPROVED"],
  ];

  it.each(allowed)("%s --%s(%s)--> %s", (from, action, role, to) => {
    expect(nextHallStatus(from, action, role)).toEqual({ ok: true, to });
  });

  it("rejects every transition that is not in the table", () => {
    const ok = new Set(allowed.map(([from, action]) => `${from}:${action}`));
    for (const from of HALL_STATUSES)
      for (const action of HALL_ACTIONS) {
        if (ok.has(`${from}:${action}`)) continue;
        const role = action === "SUBMIT" ? "HALL_MANAGER" : "ADMIN";
        expect(nextHallStatus(from, action, role)).toEqual({
          ok: false,
          reason: "INVALID_TRANSITION",
        });
      }
  });

  it("REJECTED is terminal", () => {
    expect(adminActionsFor("REJECTED")).toEqual([]);
    expect(nextHallStatus("REJECTED", "SUBMIT", "HALL_MANAGER").ok).toBe(false);
  });

  it("only the manager submits and only the admin decides", () => {
    expect(nextHallStatus("DRAFT", "SUBMIT", "ADMIN")).toEqual({ ok: false, reason: "FORBIDDEN" });
    expect(nextHallStatus("UNDER_REVIEW", "APPROVE", "HALL_MANAGER")).toEqual({
      ok: false,
      reason: "FORBIDDEN",
    });
    for (const role of ["CUSTOMER", "HALL_STAFF"])
      for (const action of HALL_ACTIONS)
        expect(nextHallStatus("UNDER_REVIEW", action, role).ok).toBe(false);
  });

  it("lists admin actions per status", () => {
    expect(adminActionsFor("UNDER_REVIEW")).toEqual(["APPROVE", "REJECT", "REQUEST_CHANGES"]);
    expect(adminActionsFor("APPROVED")).toEqual(["SUSPEND", "HIDE"]);
    expect(adminActionsFor("SUSPENDED")).toEqual(["REACTIVATE"]);
    expect(adminActionsFor("DRAFT")).toEqual([]);
  });

  it("only APPROVED is public", () => {
    expect(HALL_STATUSES.filter(isPublicStatus)).toEqual(["APPROVED"]);
  });

  it("manager cannot edit while under review or after rejection", () => {
    expect(managerCanEdit("UNDER_REVIEW")).toBe(false);
    expect(managerCanEdit("REJECTED")).toBe(false);
    expect(managerCanEdit("DRAFT")).toBe(true);
    expect(managerCanEdit("NEEDS_CHANGES")).toBe(true);
    expect(managerCanEdit("APPROVED")).toBe(true);
    expect(hasBeenApproved("NEEDS_CHANGES")).toBe(false);
    expect(hasBeenApproved("SUSPENDED")).toBe(true);
  });
});
