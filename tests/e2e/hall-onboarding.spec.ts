import { expect, test, type Page } from "@playwright/test";
import { samplePdf, signInWithPassword, solidPng, uniqueSuffix } from "./helpers";

/**
 * Phase 2 acceptance: a new manager applies, the admin approves, and the hall
 * appears in the public list. Then: sensitive edits wait for re-approval, and
 * a suspended hall disappears from the public list.
 */
test.describe.configure({ mode: "serial" });

const s = uniqueSuffix();
const email = `e2e-hall-${s}@munasaba.test`;
const hallName = `قاعة التجربة ${s}`;
let hallUrl = "";

async function signOut(page: Page) {
  await page.getByRole("button", { name: "تسجيل الخروج" }).first().click();
  await expect
    .poll(async () =>
      (await page.context().cookies()).some((c) => c.name.includes("session-token")),
    )
    .toBe(false);
}

async function signIn(page: Page, login: string, password?: string) {
  await signInWithPassword(page, login, password);
  await expect(page).toHaveURL(/\/(admin|hall-dashboard)$/);
}

async function save(page: Page) {
  await page.getByRole("button", { name: "حفظ ومتابعة" }).click();
}

test("a new hall manager applies with a complete application", async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto("/sign-up?type=hall");
  await page.getByLabel("الاسم الكامل", { exact: true }).fill("مالك قاعة تجريبي");
  await page.getByLabel("البريد الإلكتروني", { exact: true }).fill(email);
  await page.getByLabel("رقم الجوال", { exact: true }).fill(`+96652${s}`);
  await page.getByLabel("كلمة المرور", { exact: true }).fill("Test-pass-123");
  await page.getByRole("button", { name: "إنشاء الحساب" }).click();
  await expect(page).toHaveURL(/\/hall-dashboard$/);

  await page.getByRole("link", { name: "أضف قاعة" }).click();
  // Step 1: basics
  await page.getByLabel("اسم القاعة", { exact: true }).fill(hallName);
  await page.getByLabel("نوع القاعة").selectOption("MIXED");
  await page
    .getByLabel("وصف القاعة")
    .fill("قاعة تجريبية للاختبار الآلي، بيانات وهمية بالكامل وتصميم أنيق.");
  await page.getByRole("button", { name: "ابدأ الطلب" }).click();
  // Step 2: location
  await expect(page).toHaveURL(/\/edit\/location$/);
  hallUrl = page.url().replace(/\/edit\/location$/, "");
  await page.getByLabel("المدينة").selectOption("جدة");
  await page.getByLabel("الحي").selectOption("الروضة");
  await save(page);
  await expect(page.getByText("حدّد موقع القاعة (خط العرض وخط الطول).").first()).toBeVisible();
  await page.getByLabel("خط العرض").fill("21.5810");
  await page.getByLabel("خط الطول").fill("39.1653");
  await save(page);
  // Step 3: capacity (server-side range check shown on the field)
  await expect(page).toHaveURL(/\/edit\/capacity$/);
  await page.getByLabel("أقل عدد ضيوف").fill("300");
  await page.getByLabel("أكبر عدد ضيوف").fill("100");
  await save(page);
  await expect(
    page.getByText("الحد الأعلى يجب أن يكون أكبر من الحد الأدنى أو مساويًا له."),
  ).toBeVisible();
  await page.getByLabel("أكبر عدد ضيوف").fill("500");
  await save(page);
  // Step 4: prices
  await expect(page).toHaveURL(/\/edit\/prices$/);
  const evening = page.getByRole("group", { name: "مسائي" });
  await evening.getByLabel("أيام الأسبوع").fill("15000");
  await evening.getByLabel("نهاية الأسبوع").fill("19000");
  await save(page);
  // Step 5: facilities
  await expect(page).toHaveURL(/\/edit\/facilities$/);
  await page.getByText("مواقف سيارات", { exact: true }).click();
  await page.getByText("جناح للعروس", { exact: true }).click();
  await save(page);
  // Step 6: photos
  await expect(page).toHaveURL(/\/edit\/photos$/);
  await page.locator("#photo-input").setInputFiles(
    [
      [180, 80, 110],
      [120, 90, 70],
      [60, 90, 140],
    ].map((rgb, i) => ({
      name: `hall-${i + 1}.png`,
      mimeType: "image/png",
      buffer: solidPng(64, 48, rgb as [number, number, number]),
    })),
  );
  await expect(page.getByText("3 من 20 صورة")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("الغلاف", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "تأخير الصورة 1" }).click();
  await expect(page.getByRole("button", { name: "تقديم الصورة 1" })).toBeDisabled();
  await page.getByRole("link", { name: "متابعة" }).click();
  // Step 7: documents (private)
  await expect(page).toHaveURL(/\/edit\/documents$/);
  for (const kind of ["COMMERCIAL_REGISTRATION", "LICENCE"]) {
    await page.locator(`#doc-${kind}`).setInputFiles({
      name: `${kind.toLowerCase()}.pdf`,
      mimeType: "application/pdf",
      buffer: samplePdf(),
    });
    await expect(page.getByText(`${kind.toLowerCase()}.pdf`)).toBeVisible();
  }
  const docHref = await page.getByRole("link", { name: "licence.pdf" }).getAttribute("href");
  const docRes = await page.request.get(docHref!);
  expect(docRes.status()).toBe(200);
  expect(docRes.headers()["cache-control"]).toContain("private");

  await page.getByRole("link", { name: "العودة إلى صفحة القاعة" }).click();
  await expect(page).toHaveURL(hallUrl);
  await page.getByRole("button", { name: "إرسال للمراجعة" }).click();
  await expect(page.getByText("قيد المراجعة").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /^تعديل/ })).toHaveCount(0);

  // Not public yet; documents stay private to other users.
  await page.goto("/halls?sort=newest");
  await expect(page.getByText(hallName)).toHaveCount(0);
  await signOut(page);
  expect((await page.request.get(docHref!)).status()).toBe(401);
  await signIn(page, "manager1@munasaba.test");
  expect((await page.request.get(docHref!)).status()).toBe(404);
  expect((await page.goto(hallUrl))?.status()).toBe(404);
});

test("admin requests changes, manager resubmits, admin approves, hall goes public", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signIn(page, "admin@munasaba.test");
  await page.goto("/admin/halls");
  await page.getByRole("link", { name: `مراجعة ${hallName}` }).click();
  await expect(page.getByRole("heading", { name: hallName })).toBeVisible();
  await expect(page.getByText("الإدارة لا تعدّل بيانات القاعة.", { exact: false })).toBeVisible();
  // Admin can open the private document.
  const docHref = await page.getByRole("link", { name: "licence.pdf" }).getAttribute("href");
  expect((await page.request.get(docHref!)).status()).toBe(200);

  await page.getByRole("button", { name: "طلب تعديلات" }).click();
  await expect(page.getByText("اكتب السبب أو الملاحظة (5 أحرف على الأقل).")).toBeVisible();
  await page.getByLabel("السبب / الملاحظة للمدير").fill("أضف سياسة واضحة للتصوير.");
  await page.getByRole("button", { name: "طلب تعديلات" }).click();
  await expect(page.getByText("بحاجة لتعديلات").first()).toBeVisible();
  await signOut(page);

  await signIn(page, email, "Test-pass-123");
  await page.goto(hallUrl);
  await expect(page.getByText("أضف سياسة واضحة للتصوير.")).toBeVisible();
  await page.getByRole("link", { name: "تعديل المعلومات الأساسية" }).click();
  await page.getByLabel("سياسات القاعة (اختياري)").fill("التصوير مسموح للمصورات المعتمدات فقط.");
  await save(page);
  await page.goto(hallUrl);
  await page.getByRole("button", { name: "إعادة الإرسال للمراجعة" }).click();
  await expect(page.getByText("قيد المراجعة").first()).toBeVisible();
  await signOut(page);

  await signIn(page, "admin@munasaba.test");
  await page.goto("/admin/halls");
  await page.getByRole("link", { name: `مراجعة ${hallName}` }).click();
  await page.getByRole("button", { name: "اعتماد" }).click();
  await expect(page.getByText("معتمدة").first()).toBeVisible();

  await page.goto("/halls?sort=newest");
  await expect(page.getByRole("heading", { name: hallName })).toBeVisible();
});

test("after approval, a name change waits for the admin and the live hall stays public", async ({
  page,
}) => {
  await signIn(page, email, "Test-pass-123");
  await page.goto(`${hallUrl}/edit/basics`);
  await expect(page.getByText("حقل حساس", { exact: false })).toBeVisible();
  await page.getByLabel("اسم القاعة", { exact: true }).fill(`${hallName} الجديدة`);
  await save(page);
  await expect(page.getByText("سيظهر بعد موافقة الإدارة", { exact: false })).toBeVisible();
  await page.goto("/halls?sort=newest");
  await expect(page.getByRole("heading", { name: hallName, exact: true })).toBeVisible();
  await signOut(page);

  await signIn(page, "admin@munasaba.test");
  await page.goto("/admin/halls?status=PENDING_CHANGES");
  await page.getByRole("link", { name: `مراجعة ${hallName}` }).click();
  await page.getByRole("button", { name: "الموافقة على التعديلات" }).click();
  await expect(page.getByRole("heading", { name: `${hallName} الجديدة` })).toBeVisible();

  // Suspended halls disappear from the public list.
  await page.getByLabel("السبب / الملاحظة للمدير").fill("إيقاف مؤقت للاختبار.");
  await page.getByRole("button", { name: "إيقاف" }).click();
  await expect(page.getByText("موقوفة").first()).toBeVisible();
  await page.goto("/halls?sort=newest");
  await expect(page.getByText(`${hallName} الجديدة`)).toHaveCount(0);
});
