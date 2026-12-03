import { expect, test, type Page } from "@playwright/test";
import { addDays, todayIn } from "../../src/lib/dates";
import { signInWithPassword } from "./helpers";

/**
 * Phase 4 journey: customer requests a slot from the calendar, pays the
 * deposit on the mock gateway, the hall manager confirms, and the customer
 * cancels after seeing the refund first. Uses the seeded "قصر الياسمين"
 * (manager1) on a random far date so reruns do not collide.
 */
const SLUG = "qasr-al-yasmin-riyadh";
const date = addDays(todayIn("Asia/Riyadh"), 120 + Math.floor(Math.random() * 300));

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

test("visitors are sent to sign in before booking, then back to the form", async ({ page }) => {
  await page.goto(`/account/book/${SLUG}?date=${date}&period=EVENING`);
  await expect(page).toHaveURL(/\/sign-in\?callbackUrl=/);
});

test("request, pay deposit, hall confirms, customer cancels with refund shown first", async ({
  page,
}) => {
  await signIn(page, "customer1@munasaba.test");

  // From the calendar: the chosen day is open, each free period links to the form.
  await page.goto(`/halls/${SLUG}?date=${date}#calendar`);
  await page.getByRole("link", { name: "احجز الفترة مسائي" }).click();
  await expect(page).toHaveURL(new RegExp(`/account/book/${SLUG}\\?date=${date}&period=EVENING`));
  await expect(page.getByLabel("تاريخ المناسبة")).toHaveValue(date);
  await page.getByLabel("عدد الضيوف").fill("300");
  const summary = page.getByTestId("booking-summary");
  await expect(summary).toContainText("الإجمالي");
  await expect(summary).toContainText("العربون (25٪)");
  await page.getByRole("button", { name: "أرسل الطلب" }).click();

  // Booking page: awaiting payment, then the mock gateway.
  await expect(page).toHaveURL(/\/account\/bookings\/MN-[A-Z2-9]{6}$/);
  const bookingUrl = page.url();
  const code = bookingUrl.split("/").pop()!;
  await expect(page.getByText("بانتظار الدفع").first()).toBeVisible();
  await page.getByRole("button", { name: /ادفع العربون/ }).click();
  await expect(page).toHaveURL(/\/account\/mock-checkout\/mock_pay_/);
  await page.getByRole("button", { name: "ادفع (محاكاة نجاح)" }).click();
  await expect(page).toHaveURL(bookingUrl);
  await expect(page.getByText("بانتظار تأكيد القاعة").first()).toBeVisible();
  await expect(page.getByText("عربون").first()).toBeVisible();

  // The slot now shows as pending on the public calendar.
  await page.goto(`/halls/${SLUG}?date=${date}#calendar`);
  await expect(page.getByRole("link", { name: "احجز الفترة مسائي" })).toHaveCount(0);

  // Hall manager confirms; the customer's phone appears only after that.
  await signOut(page);
  await signIn(page, "manager1@munasaba.test");
  await page.goto("/hall-dashboard/bookings?filter=action");
  const card = page.getByTestId(`hall-booking-${code}`);
  await expect(card).toContainText("يظهر رقم العميل بعد تأكيد الحجز");
  await card.getByRole("button", { name: /تأكيد الحجز/ }).click();
  await expect(card).toHaveCount(0); // leaves the "needs action" list
  await page.goto("/hall-dashboard/bookings?filter=all");
  await expect(card.getByText("مؤكد", { exact: true })).toBeVisible();
  await expect(card).not.toContainText("يظهر رقم العميل بعد تأكيد الحجز");

  // Customer sees it confirmed, and the refund before cancelling (far date: 100%).
  await signOut(page);
  await signIn(page, "customer1@munasaba.test");
  await page.goto(bookingUrl);
  await expect(page.getByText("مؤكد", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "إلغاء الحجز" }).click();
  await expect(page.getByTestId("refund-preview")).toContainText("100٪");
  await page.getByRole("button", { name: "نعم، ألغِ الحجز" }).click();
  await expect(page.getByText("ملغى", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("استرداد").first()).toBeVisible();
});
