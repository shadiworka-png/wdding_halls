/**
 * Development seed. ALL DATA IS FICTIONAL (public repository): names, emails
 * on the reserved .test domain, and phone numbers in an unassigned test range.
 *
 *   1 admin · 3 hall managers · 1 hall staff · 8 approved halls in 3 cities · 5 customers
 *   1 hall application under review (with fictional sample PDF documents)
 *   demo calendar: a few blocked dates and four demo bookings (codes DEMO-…),
 *   relative to today, so every calendar state can be seen
 *   past settled bookings with reviews (DEMO-R…), some with a hall reply; hall
 *   ratings are computed from these reviews (DEMO-0003 stays unreviewed to try it)
 *   default Settings (deposit 25%, commission 10%, timeouts, cancellation tiers, SAR)
 *
 * Every seeded password is SEED_PASSWORD (default "Munasaba@123").
 */
import {
  PrismaClient,
  type DayType,
  type HallType,
  type Period,
  type Prisma,
} from "@prisma/client";
import bcrypt from "bcryptjs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { DEFAULT_SETTINGS } from "../src/server/settings/defaults";
import { addDays, parseIsoDate, todayIn } from "../src/lib/dates";
import { dayTypeFor, priceFor, type PriceRow } from "../src/lib/halls/pricing";

const prisma = new PrismaClient();
const PASSWORD = process.env.SEED_PASSWORD ?? "Munasaba@123";
const SAR = 100; // minor units per riyal

type HallSeed = {
  slug: string;
  name: string;
  manager: number;
  city: string;
  area: string;
  lat: number;
  lng: number;
  type: HallType;
  capacity: [number, number];
  /** Evening weekday price in riyals; other prices derive from it. */
  base: number;
  featured: boolean;
  amenities: string[];
  description: string;
};

const halls: HallSeed[] = [
  {
    slug: "qaat-al-lulua-riyadh",
    name: "قاعة اللؤلؤة",
    manager: 0,
    city: "الرياض",
    area: "الملقا",
    lat: 24.8105,
    lng: 46.6128,
    type: "MIXED",
    capacity: [150, 600],
    base: 28000,
    featured: true,
    amenities: ["مواقف سيارات", "جناح للعروس", "إضاءة مسرحية", "نظام صوت", "مدخل لذوي الإعاقة"],
    description:
      "قاعة فاخرة بثريات كريستالية وسقف مرتفع، تناسب حفلات الزفاف الكبيرة مع جناح خاص للعروس.",
  },
  {
    slug: "qasr-al-yasmin-riyadh",
    name: "قصر الياسمين",
    manager: 0,
    city: "الرياض",
    area: "الياسمين",
    lat: 24.8255,
    lng: 46.6461,
    type: "WOMEN",
    capacity: [200, 800],
    base: 35000,
    featured: true,
    amenities: ["مواقف سيارات", "جناح للعروس", "كوشة", "خدمة ضيافة", "غرفة تجهيز"],
    description: "قصر أفراح بتصميم كلاسيكي وحدائق داخلية، بقسم نسائي مستقل وخدمة ضيافة متكاملة.",
  },
  {
    slug: "qaat-al-masa-riyadh",
    name: "قاعة الماسة",
    manager: 1,
    city: "الرياض",
    area: "النرجس",
    lat: 24.8662,
    lng: 46.6539,
    type: "MEN",
    capacity: [100, 400],
    base: 18000,
    featured: false,
    amenities: ["مواقف سيارات", "نظام صوت", "مجلس خارجي"],
    description: "قاعة رجال عصرية بمجلس خارجي وتجهيزات صوت حديثة، مناسبة للعشاء والاستقبال.",
  },
  {
    slug: "layali-al-andalus-jeddah",
    name: "قاعة ليالي الأندلس",
    manager: 1,
    city: "جدة",
    area: "الشاطئ",
    lat: 21.5847,
    lng: 39.1112,
    type: "MIXED",
    capacity: [250, 900],
    base: 40000,
    featured: true,
    amenities: ["إطلالة بحرية", "جناح للعروس", "إضاءة مسرحية", "خدمة صف السيارات", "نظام صوت"],
    description: "قاعة بطابع أندلسي وإطلالة على البحر، بأقسام مرنة تتسع لحفلات كبيرة.",
  },
  {
    slug: "qasr-al-wurud-jeddah",
    name: "قصر الورود",
    manager: 1,
    city: "جدة",
    area: "الروضة",
    lat: 21.5636,
    lng: 39.1513,
    type: "WOMEN",
    capacity: [120, 500],
    base: 22000,
    featured: false,
    amenities: ["كوشة", "غرفة تجهيز", "خدمة ضيافة", "مواقف سيارات"],
    description: "قصر نسائي أنيق بزخارف وردية ناعمة وكوشة قابلة للتخصيص.",
  },
  {
    slug: "hadiqat-al-reem-jeddah",
    name: "حديقة الريم",
    manager: 2,
    city: "جدة",
    area: "أبحر الشمالية",
    lat: 21.7642,
    lng: 39.1135,
    type: "OUTDOOR",
    capacity: [80, 350],
    base: 15000,
    featured: true,
    amenities: ["مساحة خارجية", "إضاءة حدائق", "خيمة مكيفة", "مواقف سيارات"],
    description:
      "حديقة مفتوحة بإضاءة دافئة وخيمة مكيفة، مثالية للحفلات المسائية الصغيرة والمتوسطة.",
  },
  {
    slug: "qaat-al-nukhba-dammam",
    name: "قاعة النخبة",
    manager: 2,
    city: "الدمام",
    area: "الشاطئ الغربي",
    lat: 26.4473,
    lng: 50.0982,
    type: "MIXED",
    capacity: [150, 700],
    base: 26000,
    featured: true,
    amenities: ["جناح للعروس", "إضاءة مسرحية", "نظام صوت", "مدخل لذوي الإعاقة", "مواقف سيارات"],
    description: "قاعة متعددة الاستخدامات بتصميم معاصر وخيارات تقسيم بين الرجال والنساء.",
  },
  {
    slug: "qaat-al-sana-dammam",
    name: "قاعة السنا",
    manager: 2,
    city: "الدمام",
    area: "الفيصلية",
    lat: 26.4207,
    lng: 50.0612,
    type: "WOMEN",
    capacity: [100, 450],
    base: 17000,
    featured: false,
    amenities: ["كوشة", "غرفة تجهيز", "خدمة ضيافة"],
    description: "قاعة نسائية دافئة بأسعار مناسبة وخدمة ضيافة من فريق القاعة.",
  },
];

// Multipliers applied to the evening weekday base price.
const periodFactor: Record<Period, number> = { MORNING: 0.6, EVENING: 1, FULL_DAY: 1.5 };
const dayFactor: Record<DayType, number> = { WEEKDAY: 1, WEEKEND: 1.25, SEASON: 1.5 };
const roundTo500 = (riyals: number) => Math.round(riyals / 500) * 500;

async function main() {
  const passwordHash = await bcrypt.hash(PASSWORD, 12);

  // Settings
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    await prisma.setting.upsert({
      where: { key },
      update: { value: value as Prisma.InputJsonValue },
      create: { key, value: value as Prisma.InputJsonValue },
    });
  }

  // Users
  const upsertUser = (data: {
    name: string;
    email?: string;
    phone?: string;
    role: "ADMIN" | "HALL_MANAGER" | "HALL_STAFF" | "CUSTOMER";
    phoneVerified?: boolean;
    withPassword?: boolean;
  }) => {
    const where = data.email ? { email: data.email } : { phone: data.phone! };
    const fields = {
      name: data.name,
      email: data.email ?? null,
      phone: data.phone ?? null,
      role: data.role,
      status: "ACTIVE" as const,
      passwordHash: data.withPassword === false ? null : passwordHash,
      phoneVerifiedAt: data.phoneVerified ? new Date() : null,
    };
    return prisma.user.upsert({ where, update: fields, create: fields });
  };

  await upsertUser({ name: "إدارة مناسبة", email: "admin@munasaba.test", role: "ADMIN" });

  const managers = await Promise.all([
    upsertUser({
      name: "خالد العتيبي",
      email: "manager1@munasaba.test",
      phone: "+966500000101",
      role: "HALL_MANAGER",
      phoneVerified: true,
    }),
    upsertUser({
      name: "سارة الغامدي",
      email: "manager2@munasaba.test",
      phone: "+966500000102",
      role: "HALL_MANAGER",
      phoneVerified: true,
    }),
    upsertUser({
      name: "فهد الدوسري",
      email: "manager3@munasaba.test",
      phone: "+966500000103",
      role: "HALL_MANAGER",
      phoneVerified: true,
    }),
  ]);

  // Hall staff (Phase 5): linked to the first hall in seedDemoCalendar().
  await upsertUser({
    name: "منى السبيعي",
    email: "staff1@munasaba.test",
    phone: "+966500000301",
    role: "HALL_STAFF",
    phoneVerified: true,
  });

  await Promise.all([
    upsertUser({
      name: "نورة القحطاني",
      email: "customer1@munasaba.test",
      phone: "+966500000201",
      role: "CUSTOMER",
      phoneVerified: true,
    }),
    upsertUser({ name: "عبدالله الشهري", email: "customer2@munasaba.test", role: "CUSTOMER" }),
    upsertUser({
      name: "ريم الحربي",
      email: "customer3@munasaba.test",
      phone: "+966500000203",
      role: "CUSTOMER",
      phoneVerified: true,
    }),
    upsertUser({
      name: "محمد الزهراني",
      phone: "+966500000204",
      role: "CUSTOMER",
      phoneVerified: true,
      withPassword: false,
    }),
    upsertUser({
      name: "هند المالكي",
      phone: "+966500000205",
      role: "CUSTOMER",
      phoneVerified: true,
      withPassword: false,
    }),
  ]);

  // Demo bookings are recreated each run (removed first so their halls can be too).
  const demo = { code: { startsWith: "DEMO-" } };
  await prisma.review.deleteMany({ where: { booking: demo } });
  await prisma.bookingMessage.deleteMany({ where: { booking: demo } });
  await prisma.rescheduleRequest.deleteMany({ where: { booking: demo } });
  await prisma.calendarSlot.deleteMany({ where: { booking: demo } });
  await prisma.transaction.deleteMany({ where: { booking: demo } });
  await prisma.booking.deleteMany({ where: demo });

  // Halls (recreated each run so the seed stays idempotent)
  await prisma.hall.deleteMany({
    where: { slug: { in: halls.map((h) => h.slug) }, bookings: { none: {} } },
  });

  for (const [i, h] of halls.entries()) {
    const exists = await prisma.hall.findUnique({ where: { slug: h.slug }, select: { id: true } });
    if (exists) continue; // has bookings; leave it alone
    await prisma.hall.create({
      data: {
        slug: h.slug,
        name: h.name,
        managerId: managers[h.manager]!.id,
        city: h.city,
        area: h.area,
        lat: h.lat,
        lng: h.lng,
        type: h.type,
        capacityMin: h.capacity[0],
        capacityMax: h.capacity[1],
        description: h.description,
        policies: "يُدفع العربون للمنصة عند الحجز، ويُسدَّد المبلغ المتبقي للقاعة قبل موعد الحفل.",
        amenities: h.amenities,
        status: "APPROVED",
        featured: h.featured,
        photos: {
          create: [0, 1, 2, 3].map((n) => ({
            url: `https://picsum.photos/seed/munasaba-${i + 1}-${n + 1}/1200/800`,
            alt: `${h.name} - صورة ${n + 1}`,
            order: n,
          })),
        },
        pricing: {
          create: (["MORNING", "EVENING", "FULL_DAY"] as Period[]).flatMap((period) =>
            (["WEEKDAY", "WEEKEND", "SEASON"] as DayType[]).map((dayType) => ({
              period,
              dayType,
              price: roundTo500(h.base * periodFactor[period] * dayFactor[dayType]) * SAR,
            })),
          ),
        },
        packages: {
          create: [
            {
              name: "الباقة الأساسية",
              description: "تجهيز القاعة مع الكوشة والإضاءة الأساسية.",
              price: roundTo500(h.base * 0.2) * SAR,
              maxGuests: Math.round(h.capacity[1] * 0.6),
              includedItems: ["كوشة أساسية", "إضاءة", "ضيافة قهوة وتمر"],
            },
            {
              name: "الباقة الذهبية",
              description: "تجهيز كامل مع عشاء وتصوير.",
              price: roundTo500(h.base * 0.6) * SAR,
              maxGuests: h.capacity[1],
              includedItems: ["كوشة مخصصة", "عشاء بوفيه", "تصوير فوتوغرافي", "تنسيق زهور"],
            },
          ],
        },
        services: {
          create: [
            { name: "تصوير فيديو", priceType: "FLAT", price: 3500 * SAR },
            { name: "ضيافة إضافية", priceType: "PER_GUEST", price: 45 * SAR },
            { name: "تنسيق زهور فاخر", priceType: "FLAT", price: 6000 * SAR },
          ],
        },
      },
    });
  }

  await seedApplicationUnderReview(managers[2]!.id);
  await seedDemoCalendar();
  await seedDemoReviews();

  const counts = {
    users: await prisma.user.count(),
    halls: await prisma.hall.count({ where: { status: "APPROVED" } }),
    settings: await prisma.setting.count(),
  };
  console.info(
    `Seed done: ${counts.users} users, ${counts.halls} approved halls, ${counts.settings} settings.`,
  );
}

/** A tiny one-page PDF that says it is a fictional sample (public repo: no real documents). */
function samplePdf(title: string): Buffer {
  const text = `Munasaba demo - ${title} - FICTIONAL SAMPLE`;
  const stream = `BT /F1 18 Tf 50 750 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  body += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}

/**
 * Phase 3 demo: blocked dates and two demo bookings on the first seeded hall,
 * relative to today, so the calendar shows every state (available, partly
 * available, pending, booked, closed). Booking amounts follow the settings.
 */
async function seedDemoCalendar() {
  const s = DEFAULT_SETTINGS;
  const today = todayIn(s.timezone);
  const hall = await prisma.hall.findUnique({
    where: { slug: halls[0]!.slug },
    include: { pricing: true },
  });
  const customer = await prisma.user.findUnique({ where: { email: "customer1@munasaba.test" } });
  if (!hall || !customer) return;
  const pricing = hall.pricing as PriceRow[];

  const blocks: { days: number; period: Period; reason: string }[] = [
    { days: 5, period: "MORNING", reason: "صيانة" },
    { days: 23, period: "FULL_DAY", reason: "مناسبة خاصة للقاعة" },
  ];
  for (const b of blocks) {
    await prisma.calendarSlot.upsert({
      where: {
        hallId_date_period: {
          hallId: hall.id,
          date: parseIsoDate(addDays(today, b.days))!,
          period: b.period,
        },
      },
      update: { state: "CLOSED", reason: b.reason, bookingId: null },
      create: {
        hallId: hall.id,
        date: parseIsoDate(addDays(today, b.days))!,
        period: b.period,
        state: "CLOSED",
        reason: b.reason,
      },
    });
  }

  type DemoStatus = "CONFIRMED" | "AWAITING_HALL_CONFIRMATION" | "COMPLETED" | "CANCELLED";
  const bookings: { code: string; days: number; period: Period; status: DemoStatus }[] = [
    { code: "DEMO-0001", days: 9, period: "EVENING", status: "CONFIRMED" },
    { code: "DEMO-0002", days: 16, period: "FULL_DAY", status: "AWAITING_HALL_CONFIRMATION" },
    // Phase 5 demo (finances and reports): a past event with the balance paid at
    // the hall, and a customer cancellation 20 days ahead (50% refund tier).
    { code: "DEMO-0003", days: -12, period: "EVENING", status: "COMPLETED" },
    { code: "DEMO-0004", days: 20, period: "MORNING", status: "CANCELLED" },
  ];
  const goldPackage = await prisma.package.findFirst({
    where: { hallId: hall.id, name: "الباقة الذهبية" },
  });
  for (const b of bookings) {
    const date = addDays(today, b.days);
    const hallPrice = priceFor(pricing, b.period, dayTypeFor(date, s));
    if (hallPrice === null) continue;
    const pkg = b.status === "COMPLETED" ? goldPackage : null;
    const total = hallPrice + (pkg?.price ?? 0);
    const depositAmount = Math.round((total * s.depositPercent) / 100);
    const now = new Date();
    const confirmed = b.status === "CONFIRMED" || b.status === "COMPLETED";
    const refundAmount = b.status === "CANCELLED" ? Math.round(depositAmount / 2) : null;
    const booking = await prisma.booking.create({
      data: {
        code: b.code,
        customerId: customer.id,
        hallId: hall.id,
        date: parseIsoDate(date)!,
        period: b.period,
        guests: 300,
        packageId: pkg?.id ?? null,
        hallPrice,
        packagePrice: pkg?.price ?? 0,
        total,
        depositPercent: s.depositPercent,
        commissionPercent: s.commissionPercent,
        depositAmount,
        balanceAmount: total - depositAmount,
        balancePaidAt: b.status === "COMPLETED" ? now : null,
        currency: s.currency,
        status: b.status,
        paidAt: now,
        confirmDeadline: new Date(now.getTime() + s.confirmTimeoutHours * 3_600_000),
        confirmedAt: confirmed || b.status === "CANCELLED" ? now : null,
        cancelledBy: b.status === "CANCELLED" ? "CUSTOMER" : null,
        cancelledAt: b.status === "CANCELLED" ? now : null,
        refundAmount,
      },
    });
    await prisma.transaction.create({
      data: {
        bookingId: booking.id,
        hallId: hall.id,
        type: "DEPOSIT",
        amount: depositAmount,
        currency: s.currency,
        method: "GATEWAY",
        status: "SUCCEEDED",
        gatewayRef: `mock_${b.code}`,
      },
    });
    if (refundAmount) {
      await prisma.transaction.create({
        data: {
          bookingId: booking.id,
          hallId: hall.id,
          type: "REFUND",
          amount: refundAmount,
          currency: s.currency,
          method: "GATEWAY",
          status: "SUCCEEDED",
          gatewayRef: `mock_refund_${b.code}`,
        },
      });
    }
    if (b.status === "CANCELLED") continue; // a cancelled booking frees its slot
    const state = confirmed ? "BOOKED" : "PENDING";
    await prisma.calendarSlot.upsert({
      where: {
        hallId_date_period: { hallId: hall.id, date: parseIsoDate(date)!, period: b.period },
      },
      update: { state, bookingId: booking.id, reason: null },
      create: {
        hallId: hall.id,
        date: parseIsoDate(date)!,
        period: b.period,
        state,
        bookingId: booking.id,
      },
    });
  }

  // Phase 5 demo: a receptionist on this hall, view-only (no date blocking).
  const staff = await prisma.user.findUnique({ where: { email: "staff1@munasaba.test" } });
  if (staff) {
    await prisma.hallStaff.upsert({
      where: { hallId_userId: { hallId: hall.id, userId: staff.id } },
      update: { canBlockDates: false },
      create: { hallId: hall.id, userId: staff.id, canBlockDates: false },
    });
  }
}

/** Fictional review texts (rating, aspects, comment, optional hall reply). */
const demoReviews: {
  rating: number;
  sub: [number, number, number, number];
  comment: string;
  reply?: string;
}[] = [
  {
    rating: 5,
    sub: [5, 5, 4, 5],
    comment: "تنظيم رائع وفريق متعاون من أول يوم حتى نهاية الحفل، والقاعة أجمل من الصور.",
    reply: "شكرًا لكم، سعدنا بخدمتكم ونتمنى لكم حياة سعيدة.",
  },
  {
    rating: 4,
    sub: [4, 5, 4, 4],
    comment: "القاعة نظيفة والضيافة ممتازة، فقط المواقف كانت مزدحمة قليلًا وقت الدخول.",
  },
  {
    rating: 5,
    sub: [5, 4, 5, 5],
    comment: "السعر مناسب مقارنة بالخدمة، والإضاءة والكوشة كانت كما اتفقنا تمامًا.",
  },
  {
    rating: 3,
    sub: [4, 3, 3, 4],
    comment: "التجربة جيدة بشكل عام لكن تأخر تجهيز العشاء نصف ساعة عن الموعد.",
    reply: "نعتذر عن التأخير، وقد راجعنا ترتيب فريق الضيافة حتى لا يتكرر ذلك.",
  },
  {
    rating: 4,
    sub: [5, 4, 4, 3],
    comment: "مكان راقٍ وتعامل محترم، والموقع بعيد قليلًا عن وسط المدينة.",
  },
];

/**
 * Phase 8 demo: two or three past events per hall (all but the last, which
 * stays new and unrated), settled (deposit, commission, payout) and reviewed.
 * The hall's rating is then computed from its public reviews, as in the app.
 */
async function seedDemoReviews() {
  const s = DEFAULT_SETTINGS;
  const today = todayIn(s.timezone);
  const customers = await prisma.user.findMany({
    where: { role: "CUSTOMER" },
    orderBy: { createdAt: "asc" },
  });
  const reviewers = customers.filter((c) => c.email !== "customer1@munasaba.test");
  if (reviewers.length === 0) return;
  const aspects = ["cleanliness", "service", "value", "location"] as const;
  let n = 0;
  for (const [i, seed] of halls.slice(0, -1).entries()) {
    const hall = await prisma.hall.findUnique({
      where: { slug: seed.slug },
      include: { pricing: true },
    });
    if (!hall) continue;
    const count = 2 + (i % 2);
    for (let k = 0; k < count; k++) {
      const r = demoReviews[(i + k) % demoReviews.length]!;
      const customer = reviewers[(i + k) % reviewers.length]!;
      const date = addDays(today, -(30 + 21 * k + i));
      const period: Period = "EVENING";
      const total = priceFor(hall.pricing as PriceRow[], period, dayTypeFor(date, s));
      if (total === null) continue;
      const depositAmount = Math.round((total * s.depositPercent) / 100);
      const commission = Math.min(
        Math.round((total * s.commissionPercent) / 100),
        depositAmount,
      );
      const eventAt = parseIsoDate(date)!;
      const code = `DEMO-R${String(++n).padStart(3, "0")}`;
      const booking = await prisma.booking.create({
        data: {
          code,
          customerId: customer.id,
          hallId: hall.id,
          date: eventAt,
          period,
          guests: 250,
          hallPrice: total,
          total,
          depositPercent: s.depositPercent,
          commissionPercent: s.commissionPercent,
          depositAmount,
          balanceAmount: total - depositAmount,
          balancePaidAt: eventAt,
          currency: s.currency,
          status: "COMPLETED",
          paidAt: eventAt,
          confirmDeadline: eventAt,
          confirmedAt: eventAt,
        },
      });
      const tx = (type: "DEPOSIT" | "COMMISSION" | "PAYOUT", amount: number) => ({
        bookingId: booking.id,
        hallId: hall.id,
        type,
        amount,
        currency: s.currency,
        method: type === "DEPOSIT" ? ("GATEWAY" as const) : ("BANK_TRANSFER" as const),
        status: "SUCCEEDED" as const,
        gatewayRef: `mock_${type.toLowerCase()}_${code}`,
      });
      await prisma.transaction.createMany({
        data: [
          tx("DEPOSIT", depositAmount),
          tx("COMMISSION", commission),
          tx("PAYOUT", depositAmount - commission),
        ].filter((t) => t.amount > 0),
      });
      await prisma.calendarSlot.upsert({
        where: { hallId_date_period: { hallId: hall.id, date: eventAt, period } },
        update: { state: "BOOKED", bookingId: booking.id, reason: null },
        create: { hallId: hall.id, date: eventAt, period, state: "BOOKED", bookingId: booking.id },
      });
      const reviewedAt = new Date(eventAt.getTime() + 2 * 86_400_000);
      await prisma.review.create({
        data: {
          bookingId: booking.id,
          hallId: hall.id,
          customerId: customer.id,
          rating: r.rating,
          subRatings: Object.fromEntries(aspects.map((a, j) => [a, r.sub[j]!])),
          comment: r.comment,
          hallReply: r.reply ?? null,
          hallRepliedAt: r.reply ? new Date(reviewedAt.getTime() + 86_400_000) : null,
          createdAt: reviewedAt,
        },
      });
    }
    const agg = await prisma.review.aggregate({
      where: { hallId: hall.id, status: { in: ["VISIBLE", "FLAGGED"] } },
      _avg: { rating: true },
      _count: { _all: true },
    });
    await prisma.hall.update({
      where: { id: hall.id },
      data: {
        ratingAvg: Math.round((agg._avg.rating ?? 0) * 100) / 100,
        ratingCount: agg._count._all,
      },
    });
  }
}

/** One application waiting in the admin review queue (Phase 2 demo). */
async function seedApplicationUnderReview(managerId: string) {
  const slug = "demo-application-under-review";
  await prisma.hall.deleteMany({ where: { slug, bookings: { none: {} } } });
  if (await prisma.hall.findUnique({ where: { slug } })) return;
  const hall = await prisma.hall.create({
    data: {
      slug,
      name: "قاعة النخيل الملكية",
      managerId,
      city: "الرياض",
      area: "النرجس",
      lat: 24.8402,
      lng: 46.6731,
      type: "MIXED",
      capacityMin: 100,
      capacityMax: 450,
      description:
        "قاعة جديدة بتصميم عصري وإضاءة دافئة، تناسب حفلات الزفاف والخطوبة المتوسطة مع جناح خاص للعروس.",
      amenities: ["مواقف سيارات", "جناح للعروس", "نظام صوت"],
      status: "UNDER_REVIEW",
      submittedAt: new Date(),
      photos: {
        create: [0, 1, 2].map((n) => ({
          url: `https://picsum.photos/seed/munasaba-application-${n + 1}/1200/800`,
          alt: `قاعة النخيل الملكية - صورة ${n + 1}`,
          order: n,
        })),
      },
      pricing: {
        create: [
          { period: "EVENING", dayType: "WEEKDAY", price: 18000 * SAR },
          { period: "EVENING", dayType: "WEEKEND", price: 22000 * SAR },
          { period: "FULL_DAY", dayType: "WEEKEND", price: 30000 * SAR },
        ],
      },
    },
  });
  const root = path.resolve(process.env.STORAGE_DIR ?? ".storage");
  for (const kind of ["COMMERCIAL_REGISTRATION", "LICENCE"] as const) {
    const fileKey = `private/halls/${hall.id}/documents/sample-${kind.toLowerCase()}.pdf`;
    const bytes = samplePdf(kind);
    await mkdir(path.dirname(path.join(root, fileKey)), { recursive: true });
    await writeFile(path.join(root, fileKey), bytes);
    await prisma.hallDocument.create({
      data: {
        hallId: hall.id,
        kind,
        fileKey,
        fileName: `sample-${kind.toLowerCase()}.pdf`,
        mimeType: "application/pdf",
        sizeBytes: bytes.length,
      },
    });
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
