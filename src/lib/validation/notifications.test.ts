import { describe, expect, it } from "vitest";
import {
  announcementSchema,
  notificationPrefsSchema,
  reminderSettingsSchema,
} from "./notifications";

describe("notificationPrefsSchema", () => {
  it("reads booleans and form values", () => {
    expect(notificationPrefsSchema.parse({ email: true, sms: "on" })).toEqual({
      email: true,
      sms: true,
    });
    expect(notificationPrefsSchema.parse({})).toEqual({ email: false, sms: false });
  });
});

describe("announcementSchema", () => {
  const ok = { audience: "CUSTOMERS", title: "عرض الشتاء", body: "خصومات على حجوزات الشتاء." };
  it("accepts a valid announcement", () => {
    expect(announcementSchema.parse(ok)).toMatchObject({ audience: "CUSTOMERS", email: false });
  });
  it("rejects an unknown audience and short text", () => {
    expect(announcementSchema.safeParse({ ...ok, audience: "ADMINS" }).success).toBe(false);
    const r = announcementSchema.safeParse({ ...ok, title: "ab", body: "قصير" });
    expect(r.success).toBe(false);
    if (!r.success) {
      const msgs = r.error.issues.map((i) => i.message);
      expect(msgs).toContain("titleTooShort");
      expect(msgs).toContain("bodyTooShort");
    }
  });
});

describe("reminderSettingsSchema", () => {
  it("parses lists from text", () => {
    expect(
      reminderSettingsSchema.parse({
        paymentHoursBefore: "6",
        confirmHoursBefore: "24، 6",
        eventDaysBeforeCustomer: "1, 7",
        eventDaysBeforeHall: "",
        balanceDaysBefore: "3",
      }),
    ).toEqual({
      paymentHoursBefore: [6],
      confirmHoursBefore: [24, 6],
      eventDaysBeforeCustomer: [7, 1],
      eventDaysBeforeHall: [],
      balanceDaysBefore: 3,
    });
  });
  it("rejects out-of-range or malformed values", () => {
    const base = {
      paymentHoursBefore: "6",
      confirmHoursBefore: "24",
      eventDaysBeforeCustomer: "7",
      eventDaysBeforeHall: "1",
      balanceDaysBefore: "3",
    };
    expect(reminderSettingsSchema.safeParse({ ...base, paymentHoursBefore: "0" }).success).toBe(
      false,
    );
    expect(reminderSettingsSchema.safeParse({ ...base, confirmHoursBefore: "x" }).success).toBe(
      false,
    );
    expect(
      reminderSettingsSchema.safeParse({ ...base, eventDaysBeforeCustomer: "1,2,3,4,5" }).success,
    ).toBe(false);
    expect(reminderSettingsSchema.safeParse({ ...base, balanceDaysBefore: "" }).success).toBe(
      false,
    );
    expect(reminderSettingsSchema.safeParse({ ...base, balanceDaysBefore: "61" }).success).toBe(
      false,
    );
  });
});
