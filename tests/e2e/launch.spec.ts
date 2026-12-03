import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { signInWithPassword, uniqueSuffix } from "./helpers";

/**
 * Phase 9: launch readiness. Security headers and the health check, the
 * admin's payout release (the third main journey), personal data export and
 * account closing, and an axe accessibility scan of the key pages.
 */

async function signOut(page: Page) {
  await page.getByRole("button", { name: "تسجيل الخروج" }).first().click();
  await expect
    .poll(async () =>
      (await page.context().cookies()).some((c) => c.name.includes("session-token")),
    )
    .toBe(false);
}

test("every page carries the security headers, and the health check answers", async ({
  request,
}) => {
  const home = await request.get("/");
  const h = home.headers();
  expect(h["content-security-policy"]).toContain("frame-ancestors 'self'");
  expect(h["content-security-policy"]).toContain("object-src 'none'");
  expect(h["x-content-type-options"]).toBe("nosniff");
  expect(h["x-frame-options"]).toBe("SAMEORIGIN");
  expect(h["referrer-policy"]).toBe("strict-origin-when-cross-origin");
  expect(h["strict-transport-security"]).toContain("max-age=");
  expect(h["x-powered-by"]).toBeUndefined();

  const health = await request.get("/api/health");
  expect(health.status()).toBe(200);
  expect(await health.json()).toMatchObject({ status: "ok", db: "ok" });

  // Scheduled jobs refuse callers without the secret.
  expect((await request.post("/api/cron/notifications")).status()).toBe(401);
  expect((await request.get("/api/cron/bookings")).status()).toBe(401);
});

test("admin releases a hall's payout after the event", async ({ page }) => {
  await signInWithPassword(page, "admin@munasaba.test");
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto("/admin/payouts?status=DUE");
  const row = page.locator('[data-testid^="payout-"]').filter({
    has: page.getByRole("button", { name: /حوّل للقاعة/ }),
  });
  await expect(row.first()).toBeVisible();
  const testId = (await row.first().getAttribute("data-testid"))!;
  await row
    .first()
    .getByRole("button", { name: /حوّل للقاعة/ })
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/مرجع/).fill(`E2E-${uniqueSuffix()}`);
  await dialog.getByRole("button", { name: "سجّل التحويل" }).last().click();
  await expect(dialog).toBeHidden();

  await page.goto("/admin/payouts?status=RELEASED");
  await expect(page.getByTestId(testId)).toBeVisible();
  await expect(page.getByTestId(testId)).toContainText("حُوّل");
});

test("a customer downloads their data, then closes their account", async ({ page }) => {
  const email = `e2e-privacy-${uniqueSuffix()}@munasaba.test`;
  await page.goto("/sign-up");
  await expect(page.getByTestId("sign-up-legal").getByRole("link")).toHaveText([
    "الشروط والأحكام",
    "سياسة الخصوصية",
  ]);
  await page.getByRole("tab", { name: "بالبريد الإلكتروني" }).click();
  const panel = page.getByRole("tabpanel", { name: "بالبريد الإلكتروني" });
  await panel.getByLabel("الاسم الكامل", { exact: true }).fill("عميل الخصوصية");
  await panel.getByLabel("البريد الإلكتروني", { exact: true }).fill(email);
  await panel.getByLabel("كلمة المرور", { exact: true }).fill("Test-pass-123");
  await panel.getByRole("button", { name: "إنشاء الحساب" }).click();
  await expect(page).toHaveURL(/\/account$/);

  await page.goto("/profile#privacy");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "نزّل نسخة من بياناتي" }).click();
  const file = await (await download).path();
  const data = JSON.parse(await readFile(file!, "utf8"));
  expect(data.user.email).toBe(email);
  expect(data.user).not.toHaveProperty("passwordHash");

  const form = page.getByTestId("delete-account");
  await form.getByLabel(/للتأكيد اكتب/).fill("خطأ");
  await form.getByRole("button", { name: "احذف حسابي نهائيًا" }).click();
  await expect(form.getByText("اكتب العبارة كما هي لتأكيد الحذف.")).toBeVisible();
  await form.getByLabel(/للتأكيد اكتب/).fill("احذف حسابي");
  await form.getByRole("button", { name: "احذف حسابي نهائيًا" }).click();
  await expect(page.getByText("تم حذف حسابك.")).toBeVisible();

  await signInWithPassword(page, email, "Test-pass-123");
  await expect(page.getByText("بيانات الدخول غير صحيحة.")).toBeVisible();
});

const PAGES: { name: string; path: string; as?: string }[] = [
  { name: "home", path: "/" },
  { name: "hall search", path: "/halls" },
  { name: "hall page", path: "/halls/qasr-al-yasmin-riyadh" },
  { name: "sign in", path: "/sign-in" },
  { name: "sign up", path: "/sign-up" },
  { name: "customer account", path: "/account", as: "customer1@munasaba.test" },
  {
    name: "booking form",
    path: "/account/book/qasr-al-yasmin-riyadh",
    as: "customer1@munasaba.test",
  },
  { name: "hall dashboard", path: "/hall-dashboard", as: "manager1@munasaba.test" },
  { name: "hall calendar", path: "/hall-dashboard/calendar", as: "manager1@munasaba.test" },
  { name: "admin home", path: "/admin", as: "admin@munasaba.test" },
  { name: "admin halls", path: "/admin/halls", as: "admin@munasaba.test" },
];

test.describe("accessibility (axe, WCAG 2.1 A/AA): no serious or critical issues", () => {
  for (const p of PAGES) {
    test(p.name, async ({ page }) => {
      if (p.as) {
        await signInWithPassword(page, p.as);
        await expect(page).not.toHaveURL(/sign-in/);
      }
      await page.goto(p.path);
      await page.waitForLoadState("networkidle");
      const results = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        // Third-party map iframe content is outside our control.
        .exclude("iframe")
        .analyze();
      const serious = results.violations.filter(
        (v) => v.impact === "serious" || v.impact === "critical",
      );
      const report = serious.map(
        (v) =>
          `${v.id} (${v.impact}): ${v.help}\n  ${v.nodes
            .slice(0, 3)
            .map((n) => n.target.join(" "))
            .join("\n  ")}`,
      );
      expect(report, report.join("\n")).toEqual([]);
      if (p.as) await signOut(page);
    });
  }
});
