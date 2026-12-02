import "server-only";

/**
 * Payment gateway. The interface is fixed now; the mock implementation and
 * checkout flow arrive in Phase 4. Real gateway: docs/DECISIONS.md D-04.
 */
export type CreatePaymentInput = {
  bookingId: string;
  amount: number;
  currency: string;
  returnUrl: string;
};
export type CreatePaymentResult = { paymentId: string; checkoutUrl: string };
export type WebhookEvent = { paymentId: string; status: "SUCCEEDED" | "FAILED" };

export interface PaymentProvider {
  createPayment(input: CreatePaymentInput): Promise<CreatePaymentResult>;
  verifyWebhook(request: Request): Promise<WebhookEvent>;
  refund(input: { paymentId: string; amount: number }): Promise<{ refundId: string }>;
}
