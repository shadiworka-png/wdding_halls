import { expect, test, type Page } from "@playwright/test";
import { addDays, todayIn } from "../../src/lib/dates";
import { signInWithPassword, solidPng } from "./helpers";

/**
 * Phase 6: the site admin dashboard. A customer pays a deposit by bank
 * transfer (receipt upload), the admin accepts it, and the admin's other
 * sections load. Uses the seeded "قصر الياسمين" on a random far date.
 */
const SLUG = "qasr-al-yasmin-riyadh";
const date = addDays(todayIn("Asia/Riyadh"), 200 + Math.floor(Math.random() * 300));

async function signOut(page: Page) {
  await page.getByRole("button", { name: "تسجيل الخروج" }).first().click();
  await expect
    .poll(async () =>
      (await page.context().cookies()).some((c) => c.name.includes("session-token")),
    )
    .toBe(false);
}

async function signIn(page: Page, login: string) {
  await signInWithPassword(page, login);
  await expect(page).toHaveURL(/\/(account|hall-dashboard|admin)$/);
}

test("bank transfer: customer uploads a receipt, admin accepts it, booking awaits the hall", async ({
  page,
}) => {
  await signIn(page, "customer2@munasaba.test");
  await page.goto(`/account/book/${SLUG}?date=${date}&period=MORNING`);
  await page.getByLabel("عدد الضيوف").fill("200");
  await page.getByRole("button", { name: "أرسل الطلب" }).click();
  await expect(page).toHaveURL(/\/account\/bookings\/MN-[A-Z2-9]{6}$/);
  const bookingUrl = page.url();
  const code = bookingUrl.split("/").pop()!;

  const bank = page.getByTestId("bank-transfer");
  await expect(bank).toContainText("الآيبان");
  await bank.getByLabel(/صورة الإيصال/).setInputFiles({
    name: "receipt.png",
    mimeType: "image/png",
    buffer: solidPng(40, 40, [240, 240, 240]),
  });
  await bank.getByRole("button", { name: "ارفع الإيصال" }).click();
  await expect(page.getByText("إيصالك قيد المراجعة")).toBeVisible();
  // While the receipt waits, the customer can neither pay again nor cancel.
  await expect(page.getByRole("button", { name: /ادفع العربون/ })).toHaveCount(0);

  await signOut(page);
  await signIn(page, "admin@munasaba.test");
  await page.goto("/admin/payments");
  const row = page.getByTestId(`receipt-${code}`);
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: /اعتماد: وصل المبلغ/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(code);
  await dialog.getByRole("button", { name: "اعتماد: وصل المبلغ" }).click();
  await expect(row).toHaveCount(0);

  await page.goto(`/admin/bookings/${code}`);
  await expect(page.getByText("بانتظار تأكيد القاعة").first()).toBeVisible();
  await expect(page.getByText("تحويل بنكي").first()).toBeVisible();
});

test("admin sections load, settings save, and the report exports", async ({ page }) => {
  await signIn(page, "admin@munasaba.test");
  const nav = page.getByRole("navigation", { name: "أقسام لوحة الإدارة" });
  const sections: [string, string][] = [
    ["الإيصالات", "إيصالات التحويل البنكي"],
    ["التحويلات للقاعات", "التحويلات للقاعات"],
    ["الاستردادات", "الاستردادات"],
    ["النزاعات", "النزاعات"],
    ["المستخدمون", "المستخدمون"],
    ["المحتوى", "محتوى الموقع"],
    ["سجل التدقيق", "سجل التدقيق"],
  ];
  for (const [link, heading] of sections) {
    await nav.getByRole("link", { name: link, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  }

  await nav.getByRole("link", { name: "الإعدادات", exact: true }).click();
  await expect(page.getByLabel("نسبة العربون من الإجمالي (٪)")).toHaveValue("25");
  const money = page
    .locator("form")
    .filter({ has: page.getByLabel("نسبة العربون من الإجمالي (٪)") });
  await money.getByRole("button", { name: "حفظ" }).click();
  await expect(money.getByText("تم الحفظ.")).toBeVisible();

  await nav.getByRole("link", { name: "التقارير", exact: true }).click();
  const csv = await page.request.get(
    (await page.getByRole("link", { name: "تصدير Excel (CSV)" }).getAttribute("href"))!,
  );
  expect(csv.status()).toBe(200);
  expect(csv.headers()["content-type"]).toContain("text/csv");
});

test("non-admins cannot open admin pages", async ({ page }) => {
  await signIn(page, "manager1@munasaba.test");
  for (const path of ["/admin/settings", "/admin/payouts", "/admin/users"]) {
    const res = await page.goto(path);
    expect(res?.status()).toBe(403);
  }
});
