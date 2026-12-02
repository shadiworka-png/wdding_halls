import { ar, type Messages } from "@/messages/ar";

export type Locale = "ar";
const catalogs: Record<Locale, Messages> = { ar };

/** Returns the message catalog. Only Arabic exists in v1; English can be added later. */
export function getMessages(locale: Locale = "ar"): Messages {
  return catalogs[locale];
}

/** Replaces {name} placeholders in a message. */
export function fmt(message: string, values: Record<string, string | number>): string {
  return message.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? `{${k}}`));
}

export const t = getMessages();
