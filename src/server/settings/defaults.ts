/**
 * Default platform settings. These are the SEED values for the `Setting`
 * table (CLAUDE.md: percentages, timeouts and refund tiers live in Setting,
 * not in code). Runtime code reads them through getSettings(), which falls
 * back to these only when a row is missing.
 */
export type CancellationTier = { minDaysBefore: number; refundPercent: number };

export type CityConfig = { name: string; areas: string[] };

/** A date range (inclusive, YYYY-MM-DD) priced as the SEASON day type, e.g. Eid. */
export type SeasonRange = { name: string; from: string; to: string };

export type Settings = {
  depositPercent: number;
  commissionPercent: number;
  paymentTimeoutHours: number;
  confirmTimeoutHours: number;
  cancellationTiers: CancellationTier[];
  hallOrPlatformCancellationRefundPercent: number;
  payoutTiming: "ON_CONFIRMATION" | "AFTER_EVENT";
  currency: string;
  country: string;
  timezone: string;
  digits: "latn" | "arab";
  otpTtlMinutes: number;
  otpMaxAttempts: number;
  otpResendSeconds: number;
  otpMaxPerHour: number;
  cities: CityConfig[];
  /** Facilities a hall can tick in its application (admin-managed list). */
  amenities: string[];
  minHallPhotos: number;
  maxHallPhotos: number;
  maxPhotoBytes: number;
  maxDocumentBytes: number;
  /** First column of the availability calendar (0 = Sunday … 6 = Saturday). */
  weekStartsOn: number;
  /** Weekdays (0 = Sunday … 6 = Saturday) priced at the WEEKEND rate. */
  weekendDays: number[];
  /** Date ranges priced at the SEASON rate (holidays, Eid). */
  seasons: SeasonRange[];
  /** How many months ahead customers can browse the calendar and search by date. */
  calendarMonthsAhead: number;
  /** Unpaid booking requests (AWAITING_PAYMENT) one customer may hold at once. */
  maxUnpaidHoldsPerCustomer: number;
};

export const DEFAULT_SETTINGS: Settings = {
  depositPercent: 25,
  commissionPercent: 10,
  paymentTimeoutHours: 24,
  confirmTimeoutHours: 48,
  // Sorted from the largest threshold down; first match wins.
  cancellationTiers: [
    { minDaysBefore: 30, refundPercent: 100 },
    { minDaysBefore: 15, refundPercent: 50 },
    { minDaysBefore: 0, refundPercent: 0 },
  ],
  hallOrPlatformCancellationRefundPercent: 100,
  payoutTiming: "AFTER_EVENT",
  currency: "SAR",
  country: "SA",
  timezone: "Asia/Riyadh",
  digits: "latn",
  otpTtlMinutes: 5,
  otpMaxAttempts: 5,
  otpResendSeconds: 60,
  otpMaxPerHour: 5,
  cities: [
    { name: "الرياض", areas: ["الملقا", "النرجس", "الياسمين", "العليا"] },
    { name: "جدة", areas: ["الشاطئ", "الروضة", "أبحر الشمالية"] },
    { name: "الدمام", areas: ["الشاطئ الغربي", "الفيصلية", "المزروعية"] },
  ],
  amenities: [
    "مواقف سيارات",
    "جناح للعروس",
    "غرفة تجهيز",
    "كوشة",
    "إضاءة مسرحية",
    "نظام صوت",
    "خدمة ضيافة",
    "مطبخ تجهيز",
    "شاشات عرض",
    "مدخل لذوي الإعاقة",
    "مصلى",
    "حديقة خارجية",
    "مساحة خارجية",
    "إضاءة حدائق",
    "خيمة مكيفة",
    "مجلس خارجي",
    "إطلالة بحرية",
    "خدمة صف السيارات",
  ],
  minHallPhotos: 3,
  maxHallPhotos: 20,
  maxPhotoBytes: 5 * 1024 * 1024,
  maxDocumentBytes: 10 * 1024 * 1024,
  weekStartsOn: 0,
  // Thursday and Friday nights are the peak wedding nights (DECISIONS X-10).
  weekendDays: [4, 5],
  seasons: [],
  calendarMonthsAhead: 18,
  maxUnpaidHoldsPerCustomer: 3,
};

export type SettingKey = keyof Settings;
