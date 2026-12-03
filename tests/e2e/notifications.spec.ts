import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";
import { signInWithPassword, uniqueSuffix } from "./helpers";

/**
 * Phase 7: notifications. The admin sends an announcement; a customer sees it
 * on the bell, opens it (marked read) and the email goes out through the mock
 * provider after the request. The customer changes their channel preferences.
 */
const EMAIL_OUTBOX = "test-results/email-outbox.jsonl";

async function signOut(page: Page) {
  await page.getByRole("button", { name: "تسجيل الخروج" }).first().click();
  await expect
    .poll(async () =>
      (await page.context().cookies()).some((c) => c.name.includes("session-token")),
    )
    .toBe(false);
}

test("admin announcement reaches the customer's bell and email", async ({ page }) => {
  const title = `تعميم تجريبي ${uniqueSuffix()}`;
  await signInWithPassword(page, "admin@munasaba.test");
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/announcements");
  const form = page.getByTestId("announcement-form");
  await form.getByLabel("المستلمون").selectOption("CUSTOMERS");
  await form.getByLabel("العنوان").fill(title);
  await form.getByLabel("النص").fill("عروض خاصة على حجوزات موسم الشتاء لكل العملاء.");
  await form.getByLabel("البريد الإلكتروني أيضًا").check();
  await form.getByRole("button", { name: "إرسال التعميم" }).click();
  await expect(form).toContainText(/أُرسل التعميم إلى \d+ مستخدم/);
  await expect(page.getByTestId("announcement-history")).toContainText(title);

  // The email was sent after the request, through the mock provider.
  await expect
    .poll(async () => (await readFile(EMAIL_OUTBOX, "utf8").catch(() => "")).includes(title))
    .toBe(true);
  await signOut(page);

  await signInWithPassword(page, "customer3@munasaba.test");
  await expect(page).toHaveURL(/\/account$/);
  const bell = page.getByTestId("notification-bell");
  await expect(bell).toHaveAttribute("aria-label", /غير مقروءة/);
  await bell.click();
  await expect(page).toHaveURL(/\/notifications$/);
  const item = page.getByTestId("inbox").getByRole("link", { name: new RegExp(title) });
  await expect(item).toContainText("غير مقروء");
  await item.click();
  await expect(page).toHaveURL(/\/notifications$/);
  await expect(
    page.getByTestId("inbox").getByRole("link", { name: new RegExp(title) }),
  ).toContainText("مقروء");

  await page.getByRole("button", { name: "تعليم الكل كمقروء" }).click();
  await page.goto("/notifications?filter=unread");
  await expect(page.getByText("لا توجد إشعارات غير مقروءة.")).toBeVisible();
});

test("a customer chooses their notification channels", async ({ page }) => {
  await signInWithPassword(page, "customer1@munasaba.test");
  await expect(page).toHaveURL(/\/account$/);
  await page.goto("/profile#notifications");
  const prefs = page.getByTestId("notification-prefs");
  await expect(prefs.getByLabel("داخل الموقع (دائمًا)")).toBeDisabled();
  const sms = prefs.getByLabel("الرسائل النصية (SMS)");
  await expect(sms).toBeChecked();
  await sms.uncheck();
  await prefs.getByRole("button", { name: "حفظ" }).click();
  await expect(page.getByText("تم حفظ تفضيلات الإشعارات.").first()).toBeVisible();
  await page.reload();
  await expect(
    page.getByTestId("notification-prefs").getByLabel("الرسائل النصية (SMS)"),
  ).not.toBeChecked();

  // Restore the seeded default for other runs.
  await page.getByTestId("notification-prefs").getByLabel("الرسائل النصية (SMS)").check();
  await page.getByTestId("notification-prefs").getByRole("button", { name: "حفظ" }).click();
  await expect(page.getByText("تم حفظ تفضيلات الإشعارات.").first()).toBeVisible();
});
