import { describe, expect, it } from "vitest";
import { formatLogLine, redact, serializeError } from "./log-format";

describe("structured logs", () => {
  it("writes one JSON object with time, level and message", () => {
    const line = formatLogLine("info", "cron done", { job: "bookings", expired: 2 }, new Date(0));
    expect(JSON.parse(line)).toEqual({
      time: "1970-01-01T00:00:00.000Z",
      level: "info",
      msg: "cron done",
      job: "bookings",
      expired: 2,
    });
    expect(line).not.toContain("\n");
  });

  it("never logs secrets, even nested", () => {
    const out = redact({
      password: "x",
      user: { phone: "+966500000000", otpCode: "123456", authorization: "Bearer s" },
      iban: "SA00",
    }) as Record<string, unknown>;
    expect(out.password).toBe("[redacted]");
    expect(out.iban).toBe("[redacted]");
    expect(out.user).toEqual({
      phone: "+966500000000",
      otpCode: "[redacted]",
      authorization: "[redacted]",
    });
  });

  it("serialises errors with a short stack and the Next.js digest", () => {
    const e = Object.assign(new Error("boom"), { digest: "123" });
    const s = serializeError(e);
    expect(s).toMatchObject({ name: "Error", message: "boom", digest: "123" });
    expect(JSON.parse(formatLogLine("error", "x", { error: e })).error.message).toBe("boom");
    expect(serializeError("plain")).toEqual({ message: "plain" });
  });
});
