import { beforeEach, describe, expect, it, vi } from "vitest";

const authMock = vi.fn();
const findUnique = vi.fn();

vi.mock("./index", () => ({ auth: () => authMock() }));
vi.mock("@/lib/prisma", () => ({
  prisma: { user: { findUnique: (...a: unknown[]) => findUnique(...a) } },
}));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  forbidden: () => {
    throw new Error("FORBIDDEN");
  },
}));
// react.cache memoises per request in Next; in tests make it a pass-through.
vi.mock("react", async (orig) => ({
  ...(await orig<typeof import("react")>()),
  cache: <T>(fn: T) => fn,
}));

const { requireRole, requireUser } = await import("./session");

function signedInAs(user: { role: string; status?: string } | null) {
  authMock.mockResolvedValue(user ? { user: { id: "u1", role: user.role } } : null);
  findUnique.mockResolvedValue(
    user ? { id: "u1", name: "Test", role: user.role, status: user.status ?? "ACTIVE" } : null,
  );
}

describe("requireRole", () => {
  beforeEach(() => {
    authMock.mockReset();
    findUnique.mockReset();
  });

  it("redirects anonymous visitors to sign-in", async () => {
    signedInAs(null);
    await expect(requireRole(["ADMIN"])).rejects.toThrow("REDIRECT:/sign-in");
  });

  it("returns the user when the role is allowed", async () => {
    signedInAs({ role: "ADMIN" });
    await expect(requireRole(["ADMIN"])).resolves.toMatchObject({ id: "u1", role: "ADMIN" });
  });

  it("answers 403 for a signed-in user with the wrong role", async () => {
    signedInAs({ role: "CUSTOMER" });
    await expect(requireRole(["ADMIN"])).rejects.toThrow("FORBIDDEN");
    signedInAs({ role: "HALL_MANAGER" });
    await expect(requireRole(["CUSTOMER"])).rejects.toThrow("FORBIDDEN");
  });

  it("uses the role stored in the DB, not a stale one in the session token", async () => {
    authMock.mockResolvedValue({ user: { id: "u1", role: "ADMIN" } });
    findUnique.mockResolvedValue({ id: "u1", role: "CUSTOMER", status: "ACTIVE" });
    await expect(requireRole(["ADMIN"])).rejects.toThrow("FORBIDDEN");
  });

  it("blocks suspended users", async () => {
    signedInAs({ role: "CUSTOMER", status: "SUSPENDED" });
    await expect(requireRole(["CUSTOMER"])).rejects.toThrow("FORBIDDEN");
  });

  it("treats a session whose user was deleted as signed out", async () => {
    authMock.mockResolvedValue({ user: { id: "gone", role: "ADMIN" } });
    findUnique.mockResolvedValue(null);
    await expect(requireRole(["ADMIN"])).rejects.toThrow("REDIRECT:/sign-in");
  });

  it("requireUser accepts any active role", async () => {
    for (const role of ["CUSTOMER", "HALL_MANAGER", "HALL_STAFF", "ADMIN"]) {
      signedInAs({ role });
      await expect(requireUser()).resolves.toMatchObject({ role });
    }
  });
});
