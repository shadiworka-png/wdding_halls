import { describe, expect, it } from "vitest";
import { canViewHallDocument } from "./access";

describe("private hall documents", () => {
  const active = (id: string, role: string) => ({ id, role, status: "ACTIVE" });
  it("are visible to the hall's manager and admins only", () => {
    expect(canViewHallDocument(active("m1", "HALL_MANAGER"), "m1")).toBe(true);
    expect(canViewHallDocument(active("a1", "ADMIN"), "m1")).toBe(true);
    expect(canViewHallDocument(active("m2", "HALL_MANAGER"), "m1")).toBe(false);
    expect(canViewHallDocument(active("m1", "HALL_STAFF"), "m1")).toBe(false);
    expect(canViewHallDocument(active("c1", "CUSTOMER"), "m1")).toBe(false);
    expect(canViewHallDocument(null, "m1")).toBe(false);
    expect(canViewHallDocument({ id: "m1", role: "HALL_MANAGER", status: "SUSPENDED" }, "m1")).toBe(
      false,
    );
  });
});
