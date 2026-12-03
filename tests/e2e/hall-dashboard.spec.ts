import { expect, test, type Page } from "@playwright/test";
import { addDays, todayIn } from "../../src/lib/dates";
import { signInWithPassword, uniqueSuffix } from "./helpers";

/**
 * Phase 5: the hall manager dashboard. Uses the seeded "قاعة اللؤلؤة"
 * (manager1, with demo bookings and a view-only receptionist, staff1) on a
 * random far date so reruns do not collide.
 */
const SLUG = "qaat-al-lulua-riyadh";
const HALL = "قاعة اللؤلؤة";
const date = addDays(todayIn("Asia/Riyadh"), 150 + Math.floor(Math.random() * 300));

async function signIn(page: Page, login: string) {
  await signInWithPassword(page, login);
  await expect(page).toHaveURL(/\/hall-dashboard$/);
}

async function hallId(page: Page) {
  await page.goto("/hall-dashboard/calendar");
  const value = await page
    .getByLabel("القاعة", { exact: true })
    .locator("option", { hasText: HALL })
    .getAttribute("value");
  expect(value).toBeTruthy();
  return value!;
}

test("manager sees the overview, finances with the balance recorded, and reports with an export", async ({
  page,
}) => {
  await signIn(page, "manager1@munasaba.test");
  const nav = page.getByRole("navigation", { name: "أقسام لوحة القاعة" });
  for (const name of ["نظرة عامة", "الحجوزات", "التقويم", "المالية", "التقارير", "الموظفون"])
    await expect(nav.getByRole("link", { name })).toBeVisible();
  await expect(page.getByText("طلبات مدفوعة بانتظار تأكيدك")).toBeVisible();
  await expect(page.getByText("عرابين محفوظة لدى المنصة").first()).toBeVisible();

  await nav.getByRole("link", { name: "المالية" }).click();
  await expect(page).toHaveURL(/\/hall-dashboard\/finances$/);
  const completed = page.getByTestId("finance-DEMO-0003");
  await expect(completed).toContainText("تم الاستلام");
  await expect(page.getByTestId("finance-DEMO-0001")).toContainText("لم يُستلم");

  await nav.getByRole("link", { name: "التقارير" }).click();
  await expect(page.getByRole("heading", { name: "الباقات الأكثر طلبًا" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "الإلغاء والرفض" })).toBeVisible();
  const csv = await page.request.get(
    await page
      .getByRole("link", { name: "تصدير Excel (CSV)" })
      .getAttribute("href")
      .then((h) => h!),
  );
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-type"]).toContain("text/csv");
  expect(await csv.text()).toContain("نسبة الإشغال");
});

test("manager closes a period on the calendar; customers cannot book it until it is re-opened", async ({
  page,
}) => {
  await signIn(page, "manager1@munasaba.test");
  const id = await hallId(page);
  await page.goto(`/hall-dashboard/calendar?hall=${id}&date=${date}`);
  const evening = page.getByTestId("manager-day-detail").getByTestId("period-EVENING");
  await evening.getByLabel(/سبب الإغلاق/).fill("صيانة التكييف");
  await evening.getByRole("button", { name: "إغلاق فترة مسائي" }).click();
  await expect(evening).toContainText("أغلقتها القاعة: صيانة التكييف");
  await expect(evening.getByText("مغلق", { exact: true })).toBeVisible();

  // Public calendar: the evening is no longer bookable, the morning still is.
  await page.goto(`/halls/${SLUG}?date=${date}#calendar`);
  const detail = page.getByTestId("calendar-day-detail");
  await expect(detail.getByRole("link", { name: "احجز الفترة صباحي" })).toBeVisible();
  await expect(detail.getByRole("link", { name: "احجز الفترة مسائي" })).toHaveCount(0);

  await page.goto(`/hall-dashboard/calendar?hall=${id}&date=${date}`);
  await evening.getByRole("button", { name: "إعادة فتح فترة مسائي" }).click();
  await expect(evening.getByRole("button", { name: "إغلاق فترة مسائي" })).toBeVisible();
  await page.goto(`/halls/${SLUG}?date=${date}#calendar`);
  await expect(detail.getByRole("link", { name: "احجز الفترة مسائي" })).toBeVisible();
});

test("manager adds and switches off a package", async ({ page }) => {
  await signIn(page, "manager1@munasaba.test");
  const id = await hallId(page);
  await page.goto(`/hall-dashboard/halls/${id}/catalog`);
  const name = `باقة تجربة ${uniqueSuffix()}`;
  await page.getByRole("button", { name: "إضافة باقة" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("الاسم", { exact: true }).fill(name);
  await dialog.getByLabel(/السعر/).fill("7500");
  await dialog.getByLabel("ما تشمله الباقة (عنصر في كل سطر)").fill("كوشة\nإضاءة");
  await dialog.getByRole("button", { name: "حفظ" }).click();
  const card = page.getByTestId(`package-${name}`);
  await expect(card).toContainText("معروضة للعملاء");
  await expect(card).toContainText("إضاءة");
  await card.getByRole("button", { name: `إيقاف ${name}` }).click();
  await expect(card).toContainText("موقوفة");
});

test("manager invites a receptionist; staff see bookings and calendar but never finances", async ({
  page,
}) => {
  await signIn(page, "manager1@munasaba.test");
  await page.goto("/hall-dashboard/staff");
  const phone = `+96650${uniqueSuffix()}`;
  await page.getByLabel("الاسم", { exact: true }).fill("موظف استقبال");
  await page.getByLabel("رقم الجوال", { exact: true }).fill(phone);
  await page.getByRole("checkbox", { name: HALL, exact: true }).check();
  await page.getByRole("button", { name: "إضافة", exact: true }).click();
  await expect(page.getByTestId(`staff-${phone}`)).toContainText("لم يسجّل الدخول بعد");

  // The seeded receptionist (view only) signs in.
  await page.getByRole("button", { name: "تسجيل الخروج" }).first().click();
  await expect
    .poll(async () =>
      (await page.context().cookies()).some((c) => c.name.includes("session-token")),
    )
    .toBe(false);
  await signIn(page, "staff1@munasaba.test");
  const nav = page.getByRole("navigation", { name: "أقسام لوحة القاعة" });
  await expect(nav.getByRole("link", { name: "الحجوزات" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "المالية" })).toHaveCount(0);
  await page.goto("/hall-dashboard/bookings?filter=all");
  await expect(page.getByTestId("hall-booking-DEMO-0001")).toBeVisible();
  await expect(page.getByRole("button", { name: /تأكيد الحجز/ })).toHaveCount(0);
  const res = await page.goto("/hall-dashboard/finances");
  expect(res?.status()).toBe(403);
  await page.goto(`/hall-dashboard/calendar`);
  await expect(page.getByText("لا تملك صلاحية إغلاق التواريخ").first()).toBeVisible();
});
