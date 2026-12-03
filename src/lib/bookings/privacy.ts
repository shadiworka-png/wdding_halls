/**
 * Privacy rule (CLAUDE.md): a customer's phone number is shown to a hall
 * only after the booking is confirmed.
 */
export function canSeeCustomerPhone(status: string): boolean {
  return status === "CONFIRMED" || status === "COMPLETED";
}
