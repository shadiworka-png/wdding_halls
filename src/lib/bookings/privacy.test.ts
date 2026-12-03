import { describe, expect, it } from "vitest";
import { BOOKING_STATUSES } from "./state-machine";
import { canSeeCustomerPhone } from "./privacy";

describe("canSeeCustomerPhone", () => {
  it("only after the hall confirmed", () => {
    expect(BOOKING_STATUSES.filter(canSeeCustomerPhone)).toEqual(["CONFIRMED", "COMPLETED"]);
  });
});
