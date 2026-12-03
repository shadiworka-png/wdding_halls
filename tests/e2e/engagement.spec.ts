import { expect, test, type Page } from "@playwright/test";
import { addDays, todayIn } from "../../src/lib/dates";
import { signInWithPassword, uniqueSuffix } from "./helpers";

/**
 * Phase 8: favourites, comparison, reviews (with the hall's reply and admin
 * moderation), the booking chat, the printable booking document and a date
 * change approved by the hall. Uses the seeded demo bookings on "قاعة اللؤلؤة"
 * (manager1) and a fresh booking on "قصر الياسمين" for the reschedule.
 */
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

test("a customer saves a hall and compares halls side by side", async ({ page }) => {
  await signIn(page, "customer2@munasaba.test");
  await page.goto("/halls/qasr-al-yasmin-riyadh");
  const remove = page.getByRole("button", { name: "أزل قصر الياسمين من المفضلة" });
  if (await remove.isVisible()) await remove.click(); // a rerun starts from "not saved"
  await page.getByRole("button", { name: "أضف قصر الياسمين إلى المفضلة" }).click();
  await expect(remove).toHaveAttribute("aria-pressed", "true");
  await page.goto("/account/favourites");
  await expect(page.getByRole("heading", { name: "المفضلة" })).toBeVisible();
  await expect(page.getByText("قصر الياسمين").first()).toBeVisible();

  await page.goto("/halls");
  await page.getByRole("button", { name: "أضف قصر الياسمين إلى المقارنة" }).click();
  await page.getByRole("button", { name: "أضف قاعة اللؤلؤة إلى المقارنة" }).click();
  const tray = page.getByRole("complementary", { name: /المقارنة \(/ });
  await expect(tray).toBeVisible();
  await tray.getByRole("link", { name: "قارن الآن" }).click();
  await expect(page).toHaveURL(/\/compare\?halls=/);
  const table = page.getByRole("table");
  await expect(table).toContainText("قصر الياسمين");
  await expect(table).toContainText("قاعة اللؤلؤة");
  await expect(table).toContainText("السعة");
});

test("seeded halls show real reviews with a rating summary", async ({ page }) => {
  await page.goto("/halls/qaat-al-lulua-riyadh#reviews");
  const section = page.locator("#reviews");
  await expect(section.getByTestId("review").first()).toBeVisible();
  await expect(section).toContainText("رد القاعة");
});

test("customer reviews a completed booking, hall replies, admin hides it", async ({ page }) => {
  const comment = `تجربة ممتازة والتنظيم رائع ${uniqueSuffix()}`;
  await signIn(page, "customer1@munasaba.test");
  await page.goto("/account/bookings/DEMO-0003#review");
  const submit = page.getByRole("button", { name: "أرسل التقييم" });
  test.skip(!(await submit.isVisible()), "DEMO-0003 was already reviewed: re-run the seed");

  await page
    .getByRole("group", { name: "التقييم العام" })
    .getByLabel("5 نجوم")
    .check({ force: true });
  for (const aspect of ["النظافة", "الخدمة", "القيمة مقابل السعر", "الموقع"])
    await page.getByRole("group", { name: aspect }).getByLabel("4 نجوم").check({ force: true });
  await page.getByLabel("تعليقك (اختياري)").fill(comment);
  await submit.click();
  await expect(page.getByText(comment)).toBeVisible();
  await expect(submit).toHaveCount(0);

  // The hall manager replies once.
  await signOut(page);
  await signIn(page, "manager1@munasaba.test");
  await page.goto("/hall-dashboard/reviews?filter=unanswered");
  const card = page.locator("li, article").filter({ hasText: comment }).last();
  await card.getByRole("button", { name: "ردّ" }).click();
  await card.getByLabel("ردّكم (يظهر للجميع، مرة واحدة فقط)").fill("شكرًا لكم على ثقتكم بنا.");
  await card.getByRole("button", { name: "انشر الرد" }).click();
  await expect(card).toContainText("شكرًا لكم على ثقتكم بنا.");

  // The admin hides it with a reason; it leaves the public hall page.
  await signOut(page);
  await signIn(page, "admin@munasaba.test");
  await page.goto("/admin/reviews?filter=all");
  const row = page.locator("li, article").filter({ hasText: comment }).last();
  await row.getByRole("button", { name: "إخفاء" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("سبب الإخفاء (يُرسل لصاحب التقييم)").fill("تقييم تجريبي للاختبار");
  await dialog.getByRole("button", { name: "إخفاء" }).click();
  await expect(dialog).toHaveCount(0);
  await page.goto("/halls/qaat-al-lulua-riyadh#reviews");
  await expect(page.getByText(comment)).toHaveCount(0);
});

test("customer and hall chat about a booking; the document prints", async ({ page }) => {
  const question = `هل يمكن إضافة ركن للقهوة؟ ${uniqueSuffix()}`;
  const answer = `نعم، متاح بدون رسوم إضافية ${uniqueSuffix()}`;
  await signIn(page, "customer1@munasaba.test");
  await page.goto("/account/bookings/DEMO-0001");
  await page.getByLabel("رسالتك").fill(question);
  await page.getByRole("button", { name: "إرسال", exact: true }).click();
  await expect(page.getByTestId("chat-message").filter({ hasText: question })).toBeVisible();

  await page.getByRole("link", { name: "تأكيد الحجز والإيصال (PDF)" }).click();
  await expect(page).toHaveURL(/\/account\/bookings\/DEMO-0001\/document$/);
  await expect(page.getByRole("heading", { name: "تأكيد حجز وإيصال دفع" })).toBeVisible();
  await expect(page.getByText("DEMO-0001").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "اطبع أو احفظ PDF" })).toBeVisible();

  await signOut(page);
  await signIn(page, "manager1@munasaba.test");
  await page.goto("/hall-dashboard/bookings/DEMO-0001");
  await expect(page.getByTestId("chat-message").filter({ hasText: question })).toBeVisible();
  await page.getByLabel("رسالتك").fill(answer);
  await page.getByRole("button", { name: "إرسال", exact: true }).click();
  await expect(page.getByTestId("chat-message").filter({ hasText: answer })).toBeVisible();

  await signOut(page);
  await signIn(page, "customer1@munasaba.test");
  await page.goto("/account/bookings/DEMO-0001");
  await expect(page.getByTestId("chat-message").filter({ hasText: answer })).toBeVisible();
});

test("customer moves a confirmed booking to another date, the hall approves", async ({ page }) => {
  const slug = "qasr-al-yasmin-riyadh";
  const date = addDays(todayIn("Asia/Riyadh"), 120 + Math.floor(Math.random() * 300));
  const newDate = addDays(date, 7);
  await signIn(page, "customer3@munasaba.test");
  await page.goto(`/account/book/${slug}?date=${date}&period=EVENING`);
  await page.getByLabel("عدد الضيوف").fill("200");
  await page.getByRole("button", { name: "أرسل الطلب" }).click();
  await expect(page).toHaveURL(/\/account\/bookings\/MN-[A-Z2-9]{6}$/);
  const bookingUrl = page.url();
  const code = bookingUrl.split("/").pop()!;
  await page.getByRole("button", { name: /ادفع العربون/ }).click();
  await page.getByRole("button", { name: "ادفع (محاكاة نجاح)" }).click();
  await expect(page).toHaveURL(bookingUrl);

  await signOut(page);
  await signIn(page, "manager1@munasaba.test");
  await page.goto(`/hall-dashboard/bookings/${code}`);
  await page
    .getByRole("button", { name: /تأكيد الحجز/ })
    .first()
    .click();
  await expect(page.getByText("مؤكد", { exact: true }).first()).toBeVisible();

  await signOut(page);
  await signIn(page, "customer3@munasaba.test");
  await page.goto(bookingUrl);
  const card = page.getByTestId("reschedule");
  await card.getByRole("button", { name: "اطلب تغيير الموعد" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("التاريخ الجديد").fill(newDate);
  await dialog.getByLabel("الفترة").selectOption("EVENING");
  await dialog.getByRole("button", { name: "أرسل الطلب" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(card).toContainText("بانتظار رد القاعة");

  await signOut(page);
  await signIn(page, "manager1@munasaba.test");
  await page.goto(`/hall-dashboard/bookings/${code}`);
  const request = page.getByTestId("reschedule-request");
  await request.getByRole("button", { name: "وافق على النقل" }).click();
  await expect(request).toHaveCount(0);

  await signOut(page);
  await signIn(page, "customer3@munasaba.test");
  await page.goto(bookingUrl);
  await expect(page.getByTestId("reschedule")).toContainText("نُقل حجزك");
});
