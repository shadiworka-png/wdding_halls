import { describe, expect, it } from "vitest";
import { MASK, chatState, cleanMessage, maskContactDetails, mustMaskContacts } from "./rules";

describe("chatState (C-14)", () => {
  const base = { eventDate: "2027-01-10", today: "2027-01-01", daysAfterEvent: 30 };
  it.each(["AWAITING_PAYMENT", "AWAITING_HALL_CONFIRMATION", "CONFIRMED"])(
    "is open while the booking is %s",
    (status) => expect(chatState({ ...base, status })).toBe("open"),
  );
  it.each(["EXPIRED", "REJECTED", "CANCELLED"])("is read-only once %s", (status) =>
    expect(chatState({ ...base, status })).toBe("readOnly"),
  );
  it("stays open for the configured days after a completed event", () => {
    expect(chatState({ ...base, status: "COMPLETED", today: "2027-02-09" })).toBe("open");
    expect(chatState({ ...base, status: "COMPLETED", today: "2027-02-10" })).toBe("readOnly");
  });
});

describe("contact masking before confirmation (privacy rule)", () => {
  it("masks until the booking is confirmed", () => {
    expect(mustMaskContacts("AWAITING_PAYMENT")).toBe(true);
    expect(mustMaskContacts("AWAITING_HALL_CONFIRMATION")).toBe(true);
    expect(mustMaskContacts("CONFIRMED")).toBe(false);
    expect(mustMaskContacts("COMPLETED")).toBe(false);
  });

  it.each([
    ["كلمني على 0551234567", `كلمني على ${MASK}`],
    ["رقمي +966 55 123 4567 شكرا", `رقمي ${MASK} شكرا`],
    ["055-123-4567", MASK],
    ["٠٥٥١٢٣٤٥٦٧", MASK],
    ["(055) 123 4567", `(${MASK}`],
    ["راسلني sara.m@example.com اليوم", `راسلني ${MASK} اليوم`],
  ])("masks %s", (input, out) => {
    expect(maskContactDetails(input)).toBe(out);
  });

  it("leaves ordinary numbers alone (guests, prices, dates)", () => {
    expect(maskContactDetails("يوم 10/1/2027")).toBe("يوم 10/1/2027");
    const text = "نحن 250 ضيفًا، والسعر 15000 ريال، يوم 2027-01-10";
    expect(maskContactDetails(text)).toBe(text);
  });
});

describe("cleanMessage", () => {
  it("trims and collapses blank lines", () => {
    expect(cleanMessage("  مرحبا\r\n\r\n\r\n\r\nكيف الحال  ")).toBe("مرحبا\n\nكيف الحال");
  });
});
