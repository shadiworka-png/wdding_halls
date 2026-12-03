import { readFile } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";

export const SEED_PASSWORD = process.env.SEED_PASSWORD ?? "Munasaba@123";
export const SMS_OUTBOX = "test-results/sms-outbox.jsonl";

export async function signInWithPassword(page: Page, identifier: string, password = SEED_PASSWORD) {
  await page.goto("/sign-in");
  await page.getByLabel("البريد الإلكتروني أو رقم الجوال", { exact: true }).fill(identifier);
  await page.getByLabel("كلمة المرور", { exact: true }).fill(password);
  await page.getByRole("button", { name: "دخول" }).click();
}

/** Reads the newest OTP sent to a phone by the mock SMS provider. */
export async function latestOtp(phone: string): Promise<string> {
  let code: string | undefined;
  await expect
    .poll(async () => {
      const text = await readFile(SMS_OUTBOX, "utf8").catch(() => "");
      const lines = text
        .trim()
        .split("\n")
        .filter(Boolean)
        .map((l) => JSON.parse(l) as { to: string; body: string });
      code = lines
        .reverse()
        .find((l) => l.to === phone)
        ?.body.match(/\d{6}/)?.[0];
      return code;
    })
    .toBeTruthy();
  return code!;
}

export function uniqueSuffix() {
  return `${Date.now()}`.slice(-6) + Math.floor(Math.random() * 10);
}
