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

/** The platform's account customers transfer deposits to (C-08). Fictional by default. */
export type BankTransferConfig = {
  enabled: boolean;
  bankName: string;
  accountName: string;
  iban: string;
};

export type FaqItem = { question: string; answer: string };

/** A-09: site content the admin edits (empty banner fields = the built-in home text). */
export type SiteContent = {
  bannerTitle: string;
  bannerSubtitle: string;
  faq: FaqItem[];
  terms: string;
  privacy: string;
};

/** S-04: when deadline and event reminders go out (SPEC §5.3 matrix). */
export type NotificationReminders = {
  /** Customer: hours before the payment deadline. */
  paymentHoursBefore: number[];
  /** Hall manager: hours before the confirmation deadline. */
  confirmHoursBefore: number[];
  /** Customer: days before the event. */
  eventDaysBeforeCustomer: number[];
  /** Hall manager and staff: days before the event. */
  eventDaysBeforeHall: number[];
  /** Customer and manager: days before the event while the balance is not recorded as paid. */
  balanceDaysBefore: number;
};

/** Phase 8: reviews, reschedules and booking chat (C-12, C-14, C-15). */
export type EngagementSettings = {
  /** Days after the event a customer may still review a completed booking. */
  reviewWindowDays: number;
  /** Photos a customer may attach to one review. */
  reviewMaxPhotos: number;
  /** A reschedule must be asked at least this many days before the event. */
  rescheduleMinDaysBefore: number;
  /** Free reschedules a booking may use (approved requests). */
  rescheduleMaxPerBooking: number;
  /** Hours the hall has to answer a reschedule request before it expires. */
  rescheduleResponseHours: number;
  /** Days after the event the booking chat stays open. */
  chatDaysAfterEvent: number;
  /** Messages one person may send per booking per hour (anti-spam). */
  chatMaxMessagesPerHour: number;
};

export type Settings = EngagementSettings & {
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
  bankTransfer: BankTransferConfig;
  siteContent: SiteContent;
  notificationReminders: NotificationReminders;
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
  // Fictional account (the repository is public); the admin sets the real one.
  // The IBAN is the format example from the national IBAN registry.
  bankTransfer: {
    enabled: true,
    bankName: "بنك تجريبي",
    accountName: "منصة مناسبة (حساب تجريبي)",
    iban: "SA0380000000608010167519",
  },
  reviewWindowDays: 90,
  reviewMaxPhotos: 4,
  rescheduleMinDaysBefore: 30,
  rescheduleMaxPerBooking: 1,
  rescheduleResponseHours: 48,
  chatDaysAfterEvent: 30,
  chatMaxMessagesPerHour: 30,
  notificationReminders: {
    paymentHoursBefore: [6],
    confirmHoursBefore: [24, 6],
    eventDaysBeforeCustomer: [7, 1],
    eventDaysBeforeHall: [1],
    balanceDaysBefore: 3,
  },
  siteContent: {
    bannerTitle: "",
    bannerSubtitle: "",
    faq: [
      {
        question: "لمن أدفع العربون؟",
        answer:
          "تدفع العربون لمنصة مناسبة وليس للقاعة. نحتفظ به حتى تؤكد القاعة حجزك، وإن رفضت القاعة يُسترد كاملًا.",
      },
      {
        question: "كم أسترد إذا ألغيت حجزي؟",
        answer:
          "قبل تأكيد القاعة تسترد العربون كاملًا. بعد التأكيد: 30 يومًا فأكثر قبل المناسبة 100%، ومن 15 إلى 29 يومًا 50%، وأقل من 15 يومًا لا يُسترد.",
      },
      {
        question: "هل يمكنني الدفع بتحويل بنكي؟",
        answer:
          "نعم. اختر التحويل البنكي في صفحة الحجز، وحوّل المبلغ إلى حساب المنصة، ثم ارفع صورة الإيصال لتراجعه الإدارة.",
      },
    ],
    terms:
      "مسودة: تُكتب الشروط والأحكام النهائية بعد اعتمادها قانونيًا.\n\nتعمل منصة مناسبة وسيطًا بين العملاء والقاعات، وتحتفظ بعربون الحجز حتى تأكيده وفق سياسة الإلغاء المعلنة.",
    privacy:
      "مسودة: تُكتب سياسة الخصوصية النهائية وفق نظام حماية البيانات في بلد الإطلاق.\n\nلا يظهر رقم جوال العميل للقاعة إلا بعد تأكيد الحجز، ولا نخزّن بيانات البطاقات.",
  },
};

export type SettingKey = keyof Settings;
