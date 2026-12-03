/**
 * Development seed. ALL DATA IS FICTIONAL (public repository): names, emails
 * on the reserved .test domain, and phone numbers in an unassigned test range.
 *
 *   1 admin · 3 hall managers · 8 approved halls in 3 cities · 5 customers
 *   1 hall application under review (with fictional sample PDF documents)
 *   demo calendar: a few blocked dates and two demo bookings (codes DEMO-…),
 *   relative to today, so every calendar state can be seen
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
  rating: [number, number];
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
    rating: [4.8, 36],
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
    rating: [4.6, 52],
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
    rating: [4.3, 18],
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
    rating: [4.9, 64],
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
    rating: [4.5, 27],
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
    rating: [4.4, 21],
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
    rating: [4.7, 40],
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
    rating: [0, 0],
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
    role: "ADMIN" | "HALL_MANAGER" | "CUSTOMER";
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
        ratingAvg: h.rating[0],
        ratingCount: h.rating[1],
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

  const bookings = [
    { code: "DEMO-0001", days: 9, period: "EVENING" as Period, status: "CONFIRMED" as const },
    {
      code: "DEMO-0002",
      days: 16,
      period: "FULL_DAY" as Period,
      status: "AWAITING_HALL_CONFIRMATION" as const,
    },
  ];
  for (const b of bookings) {
    const date = addDays(today, b.days);
    const hallPrice = priceFor(pricing, b.period, dayTypeFor(date, s));
    if (hallPrice === null) continue;
    const depositAmount = Math.round((hallPrice * s.depositPercent) / 100);
    const now = new Date();
    const booking = await prisma.booking.create({
      data: {
        code: b.code,
        customerId: customer.id,
        hallId: hall.id,
        date: parseIsoDate(date)!,
        period: b.period,
        guests: 300,
        hallPrice,
        total: hallPrice,
        depositPercent: s.depositPercent,
        commissionPercent: s.commissionPercent,
        depositAmount,
        balanceAmount: hallPrice - depositAmount,
        currency: s.currency,
        status: b.status,
        paidAt: now,
        confirmDeadline: new Date(now.getTime() + s.confirmTimeoutHours * 3_600_000),
        confirmedAt: b.status === "CONFIRMED" ? now : null,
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
    await prisma.calendarSlot.upsert({
      where: {
        hallId_date_period: { hallId: hall.id, date: parseIsoDate(date)!, period: b.period },
      },
      update: { state: b.status === "CONFIRMED" ? "BOOKED" : "PENDING", bookingId: booking.id },
      create: {
        hallId: hall.id,
        date: parseIsoDate(date)!,
        period: b.period,
        state: b.status === "CONFIRMED" ? "BOOKED" : "PENDING",
        bookingId: booking.id,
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
