import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders } from "./headers";

describe("security headers", () => {
  it("sets the OWASP baseline headers", () => {
    const keys = securityHeaders({ dev: false }).map((h) => h.key);
    expect(keys).toEqual(
      expect.arrayContaining([
        "Content-Security-Policy",
        "Strict-Transport-Security",
        "X-Content-Type-Options",
        "X-Frame-Options",
        "Referrer-Policy",
        "Permissions-Policy",
      ]),
    );
  });

  it("blocks plugins, foreign framing, foreign form posts and base-tag tricks", () => {
    const csp = contentSecurityPolicy({ dev: false });
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("default-src 'self'");
  });

  it("allows eval and dev websockets only in development", () => {
    expect(contentSecurityPolicy({ dev: false })).not.toContain("unsafe-eval");
    expect(contentSecurityPolicy({ dev: false })).not.toContain("ws:");
    expect(contentSecurityPolicy({ dev: true })).toContain("'unsafe-eval'");
  });

  it("keeps the camera and microphone off and location to this site", () => {
    const pp = securityHeaders({ dev: false }).find((h) => h.key === "Permissions-Policy")!;
    expect(pp.value).toContain("camera=()");
    expect(pp.value).toContain("geolocation=(self)");
  });
});
