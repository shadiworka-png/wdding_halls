import { expect, test } from "@playwright/test";
import { addDays, todayIn } from "../../src/lib/dates";

/**
 * Phase 3: public hall list, filters in the URL, hall page and availability
 * calendar. Relies on the seed's demo calendar for "قاعة اللؤلؤة":
 * CONFIRMED evening at today+9, pending full day at today+16, morning closed at today+5.
 */
const HALL = "قاعة اللؤلؤة";
const today = todayIn("Asia/Riyadh");
const bookedDay = addDays(today, 9);

test("lists approved halls with a result count and links to each hall", async ({ page }) => {
  await page.goto("/halls");
  await expect(page.getByRole("heading", { level: 2, name: /قاعة|قاعات/ }).first()).toBeVisible();
  await expect(page.locator("article").first()).toBeVisible();
  // The application under review is never listed.
  await expect(page.getByText("قاعة النخيل الملكية")).toHaveCount(0);
  await page.getByRole("link", { name: HALL, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: HALL })).toBeVisible();
});

test("filters live in the URL and can be removed as chips", async ({ page }) => {
  await page.goto("/halls");
  await page.getByLabel("المدينة").selectOption("جدة");
  await page.getByRole("button", { name: "تطبيق" }).click();
  await expect(page).toHaveURL(/city=/);
  expect(page.url()).not.toContain("area="); // empty fields are left out
  const cards = page.locator("article");
  await expect(cards.first()).toBeVisible();
  for (const text of await cards.allInnerTexts()) expect(text).toContain("جدة");

  // Shareable: the same URL gives the same results.
  await page.goto(page.url());
  await expect(page.getByRole("link", { name: "إزالة الفلتر: جدة" })).toBeVisible();
  await page.getByRole("link", { name: "إزالة الفلتر: جدة" }).click();
  await expect(page).toHaveURL(/\/halls$/);
});

test("a date + period search hides halls booked on that slot", async ({ page }) => {
  await page.goto(`/halls?date=${bookedDay}&period=EVENING`);
  await expect(page.getByRole("link", { name: HALL, exact: true })).toHaveCount(0);
  await page.goto(`/halls?date=${bookedDay}&period=MORNING`);
  await expect(page.getByRole("link", { name: HALL, exact: true })).toBeVisible();
  // FULL_DAY conflicts with the booked evening.
  await page.goto(`/halls?date=${bookedDay}&period=FULL_DAY`);
  await expect(page.getByRole("link", { name: HALL, exact: true })).toHaveCount(0);
});

test("sorting by price keeps the filters", async ({ page }) => {
  await page.goto("/halls?city=%D8%A7%D9%84%D8%B1%D9%8A%D8%A7%D8%B6");
  await page.getByLabel("ترتيب حسب").selectOption("price_asc");
  await expect(page).toHaveURL(/sort=price_asc/);
  expect(page.url()).toContain("city=");
});

test("hall page shows prices, policies and a calendar with labelled states", async ({ page }) => {
  await page.goto(`/halls?date=${bookedDay}&period=MORNING`);
  await page.getByRole("link", { name: HALL, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`date=${bookedDay}`));

  await expect(page.getByRole("heading", { name: "الأسعار" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "سياسة الإلغاء والاسترداد" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "تقويم التوفر" })).toBeVisible();

  // The searched day is preselected: evening booked, so full day is too; morning free.
  const detail = page.getByTestId("calendar-day-detail");
  await expect(detail.getByText("محجوز")).toHaveCount(2);
  await expect(detail.getByText("متاح", { exact: true })).toHaveCount(1);

  // Day buttons carry the status as text (not colour alone).
  await expect(page.getByRole("button", { name: /متاح جزئيًا/ }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: /قيد الانتظار|محجوز/ }).first()).toBeVisible();
});

test("calendar moves between months", async ({ page }) => {
  await page.goto("/halls/qaat-al-lulua-riyadh");
  const title = page.locator("#calendar [aria-live=polite]").first();
  const first = await title.innerText();
  await page.getByRole("link", { name: "الشهر التالي" }).click();
  await expect(page).toHaveURL(/month=/);
  await expect(title).not.toHaveText(first);
  await page.getByRole("link", { name: "الشهر السابق" }).click();
  await expect(title).toHaveText(first);
});

test("non-approved halls have no public page", async ({ page }) => {
  expect((await page.goto("/halls/demo-application-under-review"))?.status()).toBe(404);
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("filters open from a toggle and the calendar shows a week list", async ({ page }) => {
    await page.goto("/halls");
    await expect(page.getByLabel("المدينة")).toBeHidden();
    await page.getByRole("button", { name: "عرض الفلاتر" }).click();
    await expect(page.getByLabel("المدينة")).toBeVisible();

    await page.goto("/halls/qaat-al-lulua-riyadh");
    await expect(page.getByRole("button", { name: "الأسبوع التالي" })).toBeVisible();
    await page.getByRole("button", { name: /متاح/ }).first().click();
    await expect(page.getByTestId("calendar-day-detail").getByRole("heading")).toBeVisible();
  });
});
