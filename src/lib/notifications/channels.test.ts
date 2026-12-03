import { describe, expect, it } from "vitest";
import {
  DEFAULT_PREFS,
  MAX_DELIVERY_ATTEMPTS,
  deliveryChannels,
  nextRetryAt,
  parsePrefs,
  safeHref,
} from "./channels";

const both = { email: "a@munasaba.test", phone: "+966500000001", notificationPrefs: {} };

describe("parsePrefs", () => {
  it("defaults to email and SMS on", () => {
    expect(parsePrefs({})).toEqual(DEFAULT_PREFS);
    expect(parsePrefs(null)).toEqual({ email: true, sms: true });
    expect(parsePrefs("junk")).toEqual({ email: true, sms: true });
    expect(parsePrefs([])).toEqual({ email: true, sms: true });
  });
  it("keeps explicit choices and ignores non-booleans", () => {
    expect(parsePrefs({ email: false, sms: true })).toEqual({ email: false, sms: true });
    expect(parsePrefs({ email: "no", sms: 0 })).toEqual({ email: true, sms: true });
  });
});

describe("deliveryChannels", () => {
  it("sends urgent booking events by email and SMS", () => {
    expect(deliveryChannels("BOOKING_CONFIRMED", both)).toEqual(["EMAIL", "SMS"]);
    expect(deliveryChannels("PAYMENT_DUE_SOON", both)).toEqual(["EMAIL", "SMS"]);
    expect(deliveryChannels("CONFIRM_DUE_SOON", both)).toEqual(["EMAIL", "SMS"]);
  });
  it("keeps non-urgent events off SMS", () => {
    expect(deliveryChannels("DEPOSIT_RECEIVED", both)).toEqual(["EMAIL"]);
    expect(deliveryChannels("REFUND_TO_SEND", both)).toEqual(["EMAIL"]);
    expect(deliveryChannels("SOMETHING_NEW", both)).toEqual(["EMAIL"]);
  });
  it("respects the user's choices", () => {
    const noEmail = { ...both, notificationPrefs: { email: false } };
    const noSms = { ...both, notificationPrefs: { sms: false } };
    const none = { ...both, notificationPrefs: { email: false, sms: false } };
    expect(deliveryChannels("BOOKING_CONFIRMED", noEmail)).toEqual(["SMS"]);
    expect(deliveryChannels("BOOKING_CONFIRMED", noSms)).toEqual(["EMAIL"]);
    expect(deliveryChannels("BOOKING_CONFIRMED", none)).toEqual([]);
  });
  it("needs an address on the account", () => {
    expect(deliveryChannels("BOOKING_CONFIRMED", { ...both, email: null })).toEqual(["SMS"]);
    expect(deliveryChannels("BOOKING_CONFIRMED", { ...both, phone: null })).toEqual(["EMAIL"]);
  });
  it("lets an announcement choose its channels, still within the user's choices", () => {
    expect(deliveryChannels("ANNOUNCEMENT", both, { email: false, sms: false })).toEqual([]);
    expect(deliveryChannels("ANNOUNCEMENT", both, { email: true, sms: true })).toEqual([
      "EMAIL",
      "SMS",
    ]);
    const noSms = { ...both, notificationPrefs: { sms: false } };
    expect(deliveryChannels("ANNOUNCEMENT", noSms, { email: true, sms: true })).toEqual(["EMAIL"]);
  });
});

describe("nextRetryAt", () => {
  const now = new Date("2026-12-03T10:00:00Z");
  it("backs off 1, 5, 15, 60 minutes then gives up", () => {
    const mins = [1, 2, 3, 4].map((a) => (nextRetryAt(a, now)!.getTime() - now.getTime()) / 60_000);
    expect(mins).toEqual([1, 5, 15, 60]);
    expect(nextRetryAt(MAX_DELIVERY_ATTEMPTS, now)).toBeNull();
  });
});

describe("safeHref", () => {
  it("allows local paths only", () => {
    expect(safeHref("/account/bookings/MN-ABC")).toBe("/account/bookings/MN-ABC");
    expect(safeHref("//evil.test/x")).toBeNull();
    expect(safeHref("https://evil.test")).toBeNull();
    expect(safeHref("/\\evil.test")).toBeNull();
    expect(safeHref(42)).toBeNull();
  });
});
