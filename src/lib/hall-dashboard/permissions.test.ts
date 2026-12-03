import { describe, expect, it } from "vitest";
import { can, hallAccessFor, sectionsFor, type HallCapability } from "./permissions";

const hall = { managerId: "m1" };
const ALL: HallCapability[] = [
  "viewBookings",
  "decideBookings",
  "cancelBookings",
  "blockDates",
  "viewFinances",
  "recordBalance",
  "viewReports",
  "editHall",
  "manageStaff",
];

describe("hallAccessFor", () => {
  it("gives the hall's own manager full access", () => {
    const a = hallAccessFor({ id: "m1", role: "HALL_MANAGER", status: "ACTIVE" }, hall);
    expect(a).toEqual({ kind: "MANAGER" });
    for (const c of ALL) expect(can(a, c)).toBe(true);
  });

  it("refuses another manager, a customer and an admin", () => {
    for (const user of [
      { id: "m2", role: "HALL_MANAGER", status: "ACTIVE" },
      { id: "c1", role: "CUSTOMER", status: "ACTIVE" },
      { id: "a1", role: "ADMIN", status: "ACTIVE" },
    ]) {
      const a = hallAccessFor(user, hall);
      expect(a).toBeNull();
      for (const c of ALL) expect(can(a, c)).toBe(false);
    }
  });

  it("refuses a suspended manager and anyone signed out", () => {
    expect(hallAccessFor({ id: "m1", role: "HALL_MANAGER", status: "SUSPENDED" }, hall)).toBeNull();
    expect(hallAccessFor(null, hall)).toBeNull();
  });

  it("gives assigned staff view-only access, plus blocking only when granted", () => {
    const staff = { id: "s1", role: "HALL_STAFF", status: "ACTIVE" };
    const viewer = hallAccessFor(staff, hall, { userId: "s1", canBlockDates: false });
    const blocker = hallAccessFor(staff, hall, { userId: "s1", canBlockDates: true });
    expect(can(viewer, "viewBookings")).toBe(true);
    expect(can(viewer, "blockDates")).toBe(false);
    expect(can(blocker, "blockDates")).toBe(true);
    for (const c of [
      "decideBookings",
      "cancelBookings",
      "viewFinances",
      "recordBalance",
      "viewReports",
      "editHall",
      "manageStaff",
    ] as const) {
      expect(can(viewer, c)).toBe(false);
      expect(can(blocker, c)).toBe(false);
    }
  });

  it("refuses staff not assigned to the hall, or a link for someone else", () => {
    const staff = { id: "s1", role: "HALL_STAFF", status: "ACTIVE" };
    expect(hallAccessFor(staff, hall)).toBeNull();
    expect(hallAccessFor(staff, hall, { userId: "s2", canBlockDates: true })).toBeNull();
    expect(
      hallAccessFor({ ...staff, status: "SUSPENDED" }, hall, { userId: "s1", canBlockDates: true }),
    ).toBeNull();
  });
});

describe("sectionsFor", () => {
  it("hides finances, reports and staff from staff", () => {
    expect(sectionsFor("HALL_STAFF").map((s) => s.key)).toEqual([
      "overview",
      "bookings",
      "calendar",
    ]);
    expect(sectionsFor("HALL_MANAGER").map((s) => s.key)).toEqual([
      "overview",
      "bookings",
      "calendar",
      "finances",
      "reports",
      "reviews",
      "staff",
    ]);
  });
});
