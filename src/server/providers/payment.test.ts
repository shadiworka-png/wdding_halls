import { describe, expect, it } from "vitest";
import { MOCK_SIGNATURE_HEADER, MockPaymentProvider, signMockWebhook } from "./payment";

const provider = new MockPaymentProvider();

function webhook(body: string, signature?: string) {
  return new Request("http://localhost/api/payments/webhook", {
    method: "POST",
    body,
    headers: { [MOCK_SIGNATURE_HEADER]: signature ?? signMockWebhook(body) },
  });
}

describe("MockPaymentProvider", () => {
  it("creates a payment with a mock checkout URL", async () => {
    const p = await provider.createPayment({
      bookingId: "b",
      amount: 100,
      currency: "SAR",
      description: "x",
      returnUrl: "/",
    });
    expect(p.paymentId).toMatch(/^mock_pay_/);
    expect(p.checkoutUrl).toBe(`/account/mock-checkout/${p.paymentId}`);
  });

  it("accepts a correctly signed webhook", async () => {
    const body = JSON.stringify({ paymentId: "mock_pay_1", status: "SUCCEEDED" });
    await expect(provider.verifyWebhook(webhook(body))).resolves.toEqual({
      paymentId: "mock_pay_1",
      status: "SUCCEEDED",
    });
  });

  it("rejects a bad signature or a malformed body", async () => {
    const body = JSON.stringify({ paymentId: "mock_pay_1", status: "SUCCEEDED" });
    await expect(provider.verifyWebhook(webhook(body, "0".repeat(64)))).rejects.toThrow();
    const tampered = JSON.stringify({ paymentId: "mock_pay_2", status: "SUCCEEDED" });
    await expect(
      provider.verifyWebhook(webhook(tampered, signMockWebhook(body))),
    ).rejects.toThrow();
    const bad = JSON.stringify({ paymentId: "x", status: "MAYBE" });
    await expect(provider.verifyWebhook(webhook(bad))).rejects.toThrow();
  });
});
