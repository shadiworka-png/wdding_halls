import { expect, test } from "@playwright/test";

test("home page is Arabic, RTL and shows featured halls", async ({ page }) => {
  const response = await page.goto("/");
  expect(response?.status()).toBe(200);
  await expect(page.locator("html")).toHaveAttribute("lang", "ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await expect(page.getByRole("link", { name: "مناسبة" }).first()).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("search")).toBeVisible();
  await expect(page.getByRole("heading", { name: "قاعات مميزة" })).toBeVisible();
  await expect(page.locator("article")).not.toHaveCount(0);
});
