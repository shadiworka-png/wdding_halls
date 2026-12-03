import "server-only";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

/**
 * Payment gateway behind an interface. Real gateway: docs/DECISIONS.md D-04.
 * Card details never touch Munasaba: the customer pays on the gateway's
 * checkout page, and the gateway tells us the result by a signed webhook.
 */
export type CreatePaymentInput = {
  bookingId: string;
  amount: number;
  currency: string;
  description: string;
  returnUrl: string;
};
export type CreatePaymentResult = { paymentId: string; checkoutUrl: string };
export type WebhookEvent = { paymentId: string; status: "SUCCEEDED" | "FAILED" };

export interface PaymentProvider {
  readonly name: string;
  createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult>;
  /** Checks the signature and returns the event; throws on a bad signature. */
  verifyWebhook(request: Request): Promise<WebhookEvent>;
  refund(input: { paymentId: string; amount: number }): Promise<{ refundId: string }>;
}

export class InvalidWebhookError extends Error {
  constructor() {
    super("Invalid payment webhook");
    this.name = "InvalidWebhookError";
  }
}

export const MOCK_SIGNATURE_HEADER = "x-mock-signature";

function mockSecret(): string {
  return process.env.PAYMENT_WEBHOOK_SECRET || process.env.AUTH_SECRET || "mock-payment-secret";
}

/** HMAC-SHA256 of the raw body, as the mock gateway signs its webhooks. */
export function signMockWebhook(body: string): string {
  return createHmac("sha256", mockSecret()).update(body).digest("hex");
}

/**
 * Development gateway. The "checkout page" is a page of our own app
 * (/account/mock-checkout/:id) with "pay" and "fail" buttons; it reports the
 * result through the same code path a real webhook uses. Refunds always succeed.
 */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = "mock";

  async createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult> {
    console.info(
      `[mock-payment] checkout ${input.amount} ${input.currency} for ${input.bookingId}`,
    );
    const paymentId = `mock_pay_${randomUUID().replace(/-/g, "")}`;
    return { paymentId, checkoutUrl: `/account/mock-checkout/${paymentId}` };
  }

  async verifyWebhook(request: Request): Promise<WebhookEvent> {
    const body = await request.text();
    const given = Buffer.from(request.headers.get(MOCK_SIGNATURE_HEADER) ?? "", "utf8");
    const expected = Buffer.from(signMockWebhook(body), "utf8");
    if (given.length !== expected.length || !timingSafeEqual(given, expected))
      throw new InvalidWebhookError();
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      throw new InvalidWebhookError();
    }
    const p = parsed as Partial<WebhookEvent>;
    if (typeof p.paymentId !== "string" || (p.status !== "SUCCEEDED" && p.status !== "FAILED"))
      throw new InvalidWebhookError();
    return { paymentId: p.paymentId, status: p.status };
  }

  async refund(input: { paymentId: string; amount: number }) {
    console.info(`[mock-payment] refund ${input.amount} on ${input.paymentId}`);
    return { refundId: `mock_refund_${randomUUID().replace(/-/g, "")}` };
  }
}

let override: PaymentProvider | null = null;

/** Tests only: replace the provider (e.g. with one whose refund fails). */
export function setPaymentProviderForTests(provider: PaymentProvider | null) {
  override = provider;
}

export function getPaymentProvider(): PaymentProvider {
  if (override) return override;
  const name = process.env.PAYMENT_PROVIDER ?? "mock";
  switch (name) {
    case "mock":
      // TODO(Phase 9): refuse the mock provider in a real production deployment.
      return new MockPaymentProvider();
    default:
      throw new Error(`Unknown PAYMENT_PROVIDER "${name}"`);
  }
}
