import { describe, expect, it } from "vitest";
import {
  bankSettingsSchema,
  calendarSettingsSchema,
  cancellationSettingsSchema,
  contentSettingsSchema,
  moneySettingsSchema,
  placesSettingsSchema,
  resolveDisputeSchema,
  reviewPayoutAccountSchema,
  reviewReceiptSchema,
} from "./admin";

const issues = (r: { success: boolean; error?: { issues: { message: string }[] } }) =>
  r.success ? [] : r.error!.issues.map((i) => i.message);

describe("money settings (A-06)", () => {
  it("accepts percentages with up to two decimals, Arabic digits too", () => {
    const r = moneySettingsSchema.parse({
      depositPercent: "٢٥",
      commissionPercent: "7.5",
      payoutTiming: "ON_CONFIRMATION",
      currency: "SAR",
    });
    expect(r).toEqual({
      depositPercent: 25,
      commissionPercent: 7.5,
      payoutTiming: "ON_CONFIRMATION",
      currency: "SAR",
    });
  });

  it("refuses out-of-range or over-precise percentages and unknown values", () => {
    const base = { payoutTiming: "AFTER_EVENT", currency: "SAR" };
    expect(
      issues(moneySettingsSchema.safeParse({ ...base, depositPercent: 0, commissionPercent: 10 })),
    ).toContain("invalidPercent");
    expect(
      issues(
        moneySettingsSchema.safeParse({ ...base, depositPercent: 25, commissionPercent: 101 }),
      ),
    ).toContain("invalidPercent");
    expect(
      issues(
        moneySettingsSchema.safeParse({ ...base, depositPercent: "25.555", commissionPercent: 10 }),
      ),
    ).toContain("invalidPercent");
    expect(
      issues(moneySettingsSchema.safeParse({ ...base, depositPercent: "", commissionPercent: 10 })),
    ).toContain("invalidPercent");
    expect(
      moneySettingsSchema.safeParse({
        depositPercent: 25,
        commissionPercent: 10,
        payoutTiming: "NEVER",
        currency: "SAR",
      }).success,
    ).toBe(false);
    // 3-decimal currencies would break minor-unit maths.
    expect(
      moneySettingsSchema.safeParse({
        ...base,
        depositPercent: 25,
        commissionPercent: 10,
        currency: "KWD",
      }).success,
    ).toBe(false);
  });
});

describe("cancellation tiers (A-06)", () => {
  it("sorts tiers from the earliest cancellation down", () => {
    const r = cancellationSettingsSchema.parse({
      cancellationTiers: [
        { minDaysBefore: "0", refundPercent: "0" },
        { minDaysBefore: "30", refundPercent: "100" },
        { minDaysBefore: "15", refundPercent: "50" },
      ],
      hallOrPlatformCancellationRefundPercent: "100",
    });
    expect(r.cancellationTiers.map((x) => x.minDaysBefore)).toEqual([30, 15, 0]);
  });

  it("refuses duplicate days and a later cancellation refunding more", () => {
    const dup = cancellationSettingsSchema.safeParse({
      cancellationTiers: [
        { minDaysBefore: 30, refundPercent: 100 },
        { minDaysBefore: 30, refundPercent: 50 },
      ],
      hallOrPlatformCancellationRefundPercent: 100,
    });
    expect(issues(dup)).toContain("tiersDuplicate");
    const order = cancellationSettingsSchema.safeParse({
      cancellationTiers: [
        { minDaysBefore: 30, refundPercent: 50 },
        { minDaysBefore: 15, refundPercent: 100 },
      ],
      hallOrPlatformCancellationRefundPercent: 100,
    });
    expect(issues(order)).toContain("tiersOrder");
    expect(
      issues(
        cancellationSettingsSchema.safeParse({
          cancellationTiers: [],
          hallOrPlatformCancellationRefundPercent: 100,
        }),
      ),
    ).toContain("tiersRequired");
  });
});

describe("calendar settings (A-06, X-10, X-11)", () => {
  it("keeps unique weekend days and sorted, valid seasons", () => {
    const r = calendarSettingsSchema.parse({
      weekendDays: [5, 4, 4],
      seasons: [
        { name: "عيد الأضحى", from: "2027-05-15", to: "2027-05-20" },
        { name: "عيد الفطر", from: "2027-03-09", to: "2027-03-12" },
      ],
    });
    expect(r.weekendDays).toEqual([4, 5]);
    expect(r.seasons.map((x) => x.from)).toEqual(["2027-03-09", "2027-05-15"]);
  });

  it("refuses a season that ends before it starts or a bad date", () => {
    expect(
      issues(
        calendarSettingsSchema.safeParse({
          weekendDays: [],
          seasons: [{ name: "موسم", from: "2027-05-20", to: "2027-05-15" }],
        }),
      ),
    ).toContain("dateRange");
    expect(
      issues(
        calendarSettingsSchema.safeParse({
          weekendDays: [],
          seasons: [{ name: "موسم", from: "2027-02-30", to: "2027-03-01" }],
        }),
      ),
    ).toContain("invalidDate");
  });
});

describe("bank and places settings", () => {
  it("normalises and checks the platform IBAN", () => {
    const ok = bankSettingsSchema.parse({
      enabled: "on",
      bankName: "بنك تجريبي",
      accountName: "منصة مناسبة",
      iban: "sa03 8000 0000 6080 1016 7519",
    });
    expect(ok.iban).toBe("SA0380000000608010167519");
    expect(ok.enabled).toBe(true);
    expect(
      issues(
        bankSettingsSchema.safeParse({
          enabled: true,
          bankName: "بنك",
          accountName: "حساب",
          iban: "SA0480000000608010167519",
        }),
      ),
    ).toContain("invalidIban");
  });

  it("parses one city per line with its areas", () => {
    const r = placesSettingsSchema.parse({
      cities: "الرياض: الملقا، النرجس\nجدة: الشاطئ, الروضة\n\n",
      amenities: "مواقف\nمواقف\nكوشة",
    });
    expect(r.cities).toEqual([
      { name: "الرياض", areas: ["الملقا", "النرجس"] },
      { name: "جدة", areas: ["الشاطئ", "الروضة"] },
    ]);
    expect(r.amenities).toEqual(["مواقف", "كوشة"]);
    expect(
      issues(placesSettingsSchema.safeParse({ cities: "الرياض", amenities: "مواقف" })),
    ).toContain("invalidCities");
  });

  it("caps site content sizes", () => {
    expect(
      contentSettingsSchema.safeParse({ faq: [{ question: "سؤال؟", answer: "x" }] }).success,
    ).toBe(false);
    expect(contentSettingsSchema.parse({}).faq).toEqual([]);
  });
});

describe("admin money actions", () => {
  it("needs a note to reject a receipt, not to verify it", () => {
    const id = "c".repeat(25);
    expect(reviewReceiptSchema.safeParse({ transactionId: id, approve: true }).success).toBe(true);
    expect(
      issues(reviewReceiptSchema.safeParse({ transactionId: id, approve: false, note: "" })),
    ).toContain("noteRequired");
  });

  it("needs a note to reject a payout account, not to approve it", () => {
    const hallId = "c".repeat(25);
    expect(reviewPayoutAccountSchema.safeParse({ hallId, approve: "true" }).success).toBe(true);
    expect(
      issues(reviewPayoutAccountSchema.safeParse({ hallId, approve: false, note: "لا" })),
    ).toContain("noteRequired");
  });

  it("needs an amount for a refund resolution", () => {
    const id = "c".repeat(25);
    expect(
      issues(
        resolveDisputeSchema.safeParse({
          disputeId: id,
          action: "REFUND",
          resolution: "قرار الإدارة",
        }),
      ),
    ).toContain("invalidAmount");
    const ok = resolveDisputeSchema.parse({
      disputeId: id,
      action: "REFUND",
      resolution: "قرار الإدارة",
      amount: "150.50",
    });
    expect(ok.amount).toBe(15_050);
  });
});
