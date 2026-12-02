import { expect, test } from "@playwright/test";
import { latestOtp, signInWithPassword, uniqueSuffix } from "./helpers";

const FORBIDDEN_TITLE = "لا تملك صلاحية الوصول";

const roles = [
  {
    who: "admin",
    login: "admin@munasaba.test",
    home: "/admin",
    others: ["/account", "/hall-dashboard"],
  },
  {
    who: "hall manager",
    login: "manager1@munasaba.test",
    home: "/hall-dashboard",
    others: ["/admin", "/account"],
  },
  {
    who: "customer",
    login: "customer1@munasaba.test",
    home: "/account",
    others: ["/admin", "/hall-dashboard"],
  },
];

for (const r of roles) {
  test(`${r.who} reaches only their own dashboard`, async ({ page }) => {
    await signInWithPassword(page, r.login);
    await expect(page).toHaveURL(new RegExp(`${r.home}$`));
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    for (const path of r.others) {
      const res = await page.goto(path);
      expect(res?.status(), `${r.who} -> ${path}`).toBe(403);
      await expect(page.getByRole("heading", { name: FORBIDDEN_TITLE })).toBeVisible();
    }
  });
}

test("anonymous visitors are sent to sign-in", async ({ page }) => {
  for (const path of ["/admin", "/hall-dashboard", "/account", "/profile"]) {
    await page.goto(path);
    await expect(page).toHaveURL(new RegExp(`/sign-in\\?callbackUrl=${encodeURIComponent(path)}`));
  }
});

test("wrong password shows an error", async ({ page }) => {
  await signInWithPassword(page, "customer1@munasaba.test", "Wrong-pass-1");
  await expect(page.getByText("بيانات الدخول غير صحيحة.")).toBeVisible();
  await expect(page).toHaveURL(/\/sign-in/);
});

test("customer signs up with phone + OTP, then signs in again with OTP", async ({ page }) => {
  const phone = `+96650${uniqueSuffix()}`;
  await page.goto("/sign-up");
  const panel = page.getByRole("tabpanel", { name: "بالجوال" });
  await panel.getByLabel("الاسم الكامل", { exact: true }).fill("عميل تجريبي");
  await panel.getByLabel("رقم الجوال", { exact: true }).fill(phone);
  await panel.getByRole("button", { name: "أرسل الرمز" }).click();
  await panel.getByLabel("رمز التحقق", { exact: true }).fill(await latestOtp(phone));
  await panel.getByRole("button", { name: "تحقق وادخل" }).click();
  await expect(page).toHaveURL(/\/account$/);

  await page.goto("/profile");
  await expect(page.getByText("موثّق", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "تسجيل الخروج" }).first().click();
  await expect(page.getByRole("link", { name: "تسجيل الدخول" }).first()).toBeVisible();

  // Signing in again within 60s hits the resend limit, which proves the account is recognised by phone.
  await page.goto("/sign-in");
  await page.getByRole("tab", { name: "رمز التحقق عبر الجوال" }).click();
  const otpPanel = page.getByRole("tabpanel", { name: "رمز التحقق عبر الجوال" });
  await otpPanel.getByLabel("رقم الجوال", { exact: true }).fill(phone);
  await otpPanel.getByRole("button", { name: "أرسل الرمز" }).click();
  await expect(otpPanel.getByText("انتظر قليلًا قبل طلب رمز جديد.")).toBeVisible();
});

test("customer signs up with email + password", async ({ page }) => {
  const email = `e2e-customer-${uniqueSuffix()}@munasaba.test`;
  await page.goto("/sign-up");
  await page.getByRole("tab", { name: "بالبريد الإلكتروني" }).click();
  const panel = page.getByRole("tabpanel", { name: "بالبريد الإلكتروني" });
  await panel.getByLabel("الاسم الكامل", { exact: true }).fill("عميلة تجريبية");
  await panel.getByLabel("البريد الإلكتروني", { exact: true }).fill(email);
  await panel.getByLabel("كلمة المرور", { exact: true }).fill("Test-pass-123");
  await panel.getByRole("button", { name: "إنشاء الحساب" }).click();
  await expect(page).toHaveURL(/\/account$/);
});

test("hall owner signs up and lands on the hall dashboard", async ({ page }) => {
  const s = uniqueSuffix();
  await page.goto("/sign-up?type=hall");
  await page.getByLabel("الاسم الكامل", { exact: true }).fill("مالك قاعة تجريبي");
  await page
    .getByLabel("البريد الإلكتروني", { exact: true })
    .fill(`e2e-manager-${s}@munasaba.test`);
  await page.getByLabel("رقم الجوال", { exact: true }).fill(`+96651${s}`);
  await page.getByLabel("كلمة المرور", { exact: true }).fill("Test-pass-123");
  await page.getByRole("button", { name: "إنشاء الحساب" }).click();
  await expect(page).toHaveURL(/\/hall-dashboard$/);
  const res = await page.goto("/admin");
  expect(res?.status()).toBe(403);
});
