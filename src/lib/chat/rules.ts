import { addDays, type IsoDate } from "@/lib/dates";
import { canSeeCustomerPhone } from "@/lib/bookings/privacy";

/**
 * Booking chat rules (C-14). Pure: no DB.
 *
 *  - The chat belongs to one booking: its customer on one side, the hall
 *    (manager and assigned staff) on the other. Admins can read it (disputes)
 *    but do not write in it.
 *  - Open while the booking is active, and for `chatDaysAfterEvent` days after
 *    a completed event. Closed bookings keep their history, read-only.
 *  - Until the booking is confirmed, phone numbers and e-mail addresses in
 *    messages are masked, so the privacy rule (the hall sees the customer's
 *    phone only after confirmation) cannot be bypassed through the chat.
 */
export type ChatState = "open" | "readOnly";

const OPEN_STATUSES = ["AWAITING_PAYMENT", "AWAITING_HALL_CONFIRMATION", "CONFIRMED"];

export function chatState(input: {
  status: string;
  eventDate: IsoDate;
  today: IsoDate;
  daysAfterEvent: number;
}): ChatState {
  if (OPEN_STATUSES.includes(input.status)) return "open";
  if (input.status === "COMPLETED" && input.today <= addDays(input.eventDate, input.daysAfterEvent))
    return "open";
  return "readOnly";
}

/** True when contact details in messages must be masked (before confirmation). */
export function mustMaskContacts(status: string): boolean {
  return !canSeeCustomerPhone(status);
}

export const MASK = "•••";

// Western and Arabic-Indic (U+0660–0669, U+06F0–06F9) digits.
const D = "[0-9\\u0660-\\u0669\\u06F0-\\u06F9]";
/** 7+ digits, optionally led by "+" and split by spaces, dots, dashes or brackets. */
const PHONE = new RegExp(`\\+?${D}(?:[\\s.\\-()]*${D}){6,}`, "g");
const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu;
/** Dates such as 2027-01-10 or 10/1/2027 are not phone numbers. */
const DATE = new RegExp(
  `^(?:${D}{4}[-/.]${D}{1,2}[-/.]${D}{1,2}|${D}{1,2}[-/.]${D}{1,2}[-/.]${D}{4})$`,
);

/** Replaces phone numbers and e-mail addresses with a mask. */
export function maskContactDetails(text: string): string {
  return text.replace(EMAIL, MASK).replace(PHONE, (m) => (DATE.test(m) ? m : MASK));
}

/** Normalises a message body: trims, collapses 3+ blank lines. */
export function cleanMessage(body: string): string {
  return body
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
