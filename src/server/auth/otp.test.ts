import { describe, expect, it } from "vitest";
import {
  checkOtp,
  generateOtpCode,
  hashOtp,
  OtpService,
  type OtpRecord,
  type OtpStore,
} from "./otp";

const SECRET = "test-secret";
const PHONE = "+966500000999";

class MemoryStore implements OtpStore {
  records: OtpRecord[] = [];
  constructor(private readonly clock: () => Date) {}
  async create(data: { phone: string; codeHash: string; expiresAt: Date }) {
    const r: OtpRecord = {
      id: String(this.records.length + 1),
      attempts: 0,
      consumedAt: null,
      createdAt: this.clock(),
      ...data,
    };
    this.records.push(r);
    return r;
  }
  async findLatest(phone: string) {
    return [...this.records].reverse().find((r) => r.phone === phone) ?? null;
  }
  async countSince(phone: string, since: Date) {
    return this.records.filter((r) => r.phone === phone && r.createdAt >= since).length;
  }
  async incrementAttempts(id: string) {
    this.records.find((r) => r.id === id)!.attempts++;
  }
  async consume(id: string, at: Date) {
    const r = this.records.find((x) => x.id === id)!;
    if (r.consumedAt) return false;
    r.consumedAt = at;
    return true;
  }
}

function setup() {
  let now = new Date("2026-12-02T10:00:00Z");
  const clock = () => now;
  const store = new MemoryStore(clock);
  const service = new OtpService(
    store,
    { ttlMinutes: 5, maxAttempts: 5, resendSeconds: 60, maxPerHour: 5, secret: SECRET },
    clock,
  );
  const advance = (ms: number) => {
    now = new Date(now.getTime() + ms);
  };
  return { store, service, advance };
}

async function requestCode(service: OtpService) {
  const r = await service.request(PHONE);
  if (!r.ok) throw new Error("request failed");
  return r.code;
}

describe("generateOtpCode", () => {
  it("always returns 6 digits", () => {
    for (let i = 0; i < 500; i++) expect(generateOtpCode()).toMatch(/^\d{6}$/);
  });
});

describe("hashOtp", () => {
  it("is deterministic and bound to phone and secret", () => {
    expect(hashOtp(PHONE, "123456", SECRET)).toBe(hashOtp(PHONE, "123456", SECRET));
    expect(hashOtp(PHONE, "123456", SECRET)).not.toBe(hashOtp("+966500000998", "123456", SECRET));
    expect(hashOtp(PHONE, "123456", SECRET)).not.toBe(hashOtp(PHONE, "123456", "other"));
    expect(hashOtp(PHONE, "123456", SECRET)).not.toContain("123456");
  });
});

describe("checkOtp", () => {
  const base: OtpRecord = {
    id: "1",
    phone: PHONE,
    codeHash: hashOtp(PHONE, "123456", SECRET),
    expiresAt: new Date("2026-12-02T10:05:00Z"),
    attempts: 0,
    consumedAt: null,
    createdAt: new Date("2026-12-02T10:00:00Z"),
  };
  const cfg = { maxAttempts: 5, secret: SECRET };
  const at = new Date("2026-12-02T10:01:00Z");

  it("accepts the right code", () =>
    expect(checkOtp(base, PHONE, "123456", at, cfg)).toEqual({ ok: true }));
  it("rejects a wrong code", () =>
    expect(checkOtp(base, PHONE, "654321", at, cfg)).toEqual({ ok: false, error: "otpInvalid" }));
  it("rejects when no code exists", () =>
    expect(checkOtp(null, PHONE, "123456", at, cfg)).toEqual({ ok: false, error: "otpNotFound" }));
  it("rejects a used code", () =>
    expect(checkOtp({ ...base, consumedAt: at }, PHONE, "123456", at, cfg)).toEqual({
      ok: false,
      error: "otpNotFound",
    }));
  it("rejects at and after expiry", () => {
    expect(checkOtp(base, PHONE, "123456", base.expiresAt, cfg)).toEqual({
      ok: false,
      error: "otpExpired",
    });
  });
  it("rejects the right code after too many attempts", () =>
    expect(checkOtp({ ...base, attempts: 5 }, PHONE, "123456", at, cfg)).toEqual({
      ok: false,
      error: "otpTooManyAttempts",
    }));
});

describe("OtpService", () => {
  it("verifies a fresh code once, then never again", async () => {
    const { service } = setup();
    const code = await requestCode(service);
    expect(await service.verify(PHONE, code)).toEqual({ ok: true });
    expect(await service.verify(PHONE, code)).toEqual({ ok: false, error: "otpNotFound" });
  });

  it("does not store the plain code", async () => {
    const { service, store } = setup();
    const code = await requestCode(service);
    expect(store.records[0]!.codeHash).not.toContain(code);
  });

  it("expires codes after the TTL", async () => {
    const { service, advance } = setup();
    const code = await requestCode(service);
    advance(5 * 60 * 1000);
    expect(await service.verify(PHONE, code)).toEqual({ ok: false, error: "otpExpired" });
  });

  it("locks the code after maxAttempts wrong guesses", async () => {
    const { service } = setup();
    const code = await requestCode(service);
    const wrong = code === "000000" ? "111111" : "000000";
    for (let i = 0; i < 5; i++)
      expect(await service.verify(PHONE, wrong)).toEqual({ ok: false, error: "otpInvalid" });
    expect(await service.verify(PHONE, code)).toEqual({ ok: false, error: "otpTooManyAttempts" });
  });

  it("only the latest code is valid", async () => {
    const { service, advance } = setup();
    const first = await requestCode(service);
    advance(61_000);
    const second = await requestCode(service);
    if (first !== second)
      expect(await service.verify(PHONE, first)).toEqual({ ok: false, error: "otpInvalid" });
    expect(await service.verify(PHONE, second)).toEqual({ ok: true });
  });

  it("rate limits resends and hourly volume", async () => {
    const { service, advance } = setup();
    await requestCode(service);
    expect(await service.request(PHONE)).toEqual({ ok: false, error: "otpRateLimited" });
    for (let i = 0; i < 4; i++) {
      advance(61_000);
      expect((await service.request(PHONE)).ok).toBe(true);
    }
    advance(61_000);
    expect(await service.request(PHONE)).toEqual({ ok: false, error: "otpRateLimited" });
    advance(60 * 60 * 1000);
    expect((await service.request(PHONE)).ok).toBe(true);
  });
});
