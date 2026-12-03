import "server-only";
import type { z } from "zod";
import { DashboardError } from "./access";

/** Parses with Zod or throws a DashboardError carrying per-field message keys. */
export function parseOrThrow<S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  const fieldErrors: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = String(issue.path[0] ?? "form");
    fieldErrors[key] ??= issue.message;
  }
  throw new DashboardError("validation", fieldErrors);
}
