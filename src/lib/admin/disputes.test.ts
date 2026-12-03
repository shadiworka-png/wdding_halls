import { describe, expect, it } from "vitest";
import { canOpenDispute, disputeActionsFor } from "./disputes";

describe("canOpenDispute (A-07)", () => {
  it("needs a paid deposit and no open dispute", () => {
    expect(canOpenDispute({ status: "CONFIRMED", paid: true, hasOpenDispute: false })).toBe(true);
    expect(canOpenDispute({ status: "CONFIRMED", paid: false, hasOpenDispute: false })).toBe(false);
    expect(canOpenDispute({ status: "CONFIRMED", paid: true, hasOpenDispute: true })).toBe(false);
  });

  it("is not offered on unpaid or expired requests", () => {
    for (const status of ["AWAITING_PAYMENT", "EXPIRED"] as const)
      expect(canOpenDispute({ status, paid: true, hasOpenDispute: false })).toBe(false);
  });
});

describe("disputeActionsFor (A-07)", () => {
  it("offers a refund only while the platform holds money", () => {
    expect(disputeActionsFor({ status: "COMPLETED", heldByPlatform: 0 })).toEqual(["NONE"]);
    expect(disputeActionsFor({ status: "COMPLETED", heldByPlatform: 100 })).toEqual([
      "NONE",
      "REFUND",
    ]);
  });

  it("stays inside the booking state machine", () => {
    expect(
      disputeActionsFor({ status: "AWAITING_HALL_CONFIRMATION", heldByPlatform: 100 }),
    ).toEqual(["NONE", "REFUND", "CANCEL_BOOKING", "CONFIRM_BOOKING"]);
    expect(disputeActionsFor({ status: "CONFIRMED", heldByPlatform: 100 })).toEqual([
      "NONE",
      "REFUND",
      "CANCEL_BOOKING",
    ]);
    expect(disputeActionsFor({ status: "CANCELLED", heldByPlatform: 100 })).not.toContain(
      "CANCEL_BOOKING",
    );
  });
});
