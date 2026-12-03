import { describe, expect, it } from "vitest";
import { escapeHtml, renderEmail, renderSms } from "./render";

const base = {
  appUrl: "https://munasaba.test/",
  title: "تم تأكيد حجزك",
  body: "أكّدت القاعة الحجز.",
};

describe("renderEmail", () => {
  it("is an RTL Arabic email with a link to the page", () => {
    const e = renderEmail({ ...base, href: "/account/bookings/MN-ABC123" });
    expect(e.subject).toContain("تم تأكيد حجزك");
    expect(e.html).toContain('<html lang="ar" dir="rtl">');
    expect(e.html).toContain('href="https://munasaba.test/account/bookings/MN-ABC123"');
    expect(e.html).toContain("https://munasaba.test/profile#notifications");
    expect(e.text).toContain("https://munasaba.test/account/bookings/MN-ABC123");
  });
  it("escapes user text", () => {
    const e = renderEmail({ ...base, title: "<b>x</b>", body: 'a "b" & <script>' });
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("&lt;b&gt;x&lt;/b&gt;");
    expect(e.html).toContain("&quot;b&quot; &amp; &lt;script&gt;");
  });
  it("never links off-site", () => {
    const e = renderEmail({ ...base, href: "//evil.test" });
    expect(e.html).not.toContain("evil.test");
  });
});

describe("renderSms", () => {
  it("is one short text with the link", () => {
    expect(renderSms({ ...base, href: "/notifications" })).toBe(
      "مناسبة: تم تأكيد حجزك. أكّدت القاعة الحجز.\nhttps://munasaba.test/notifications",
    );
    expect(renderSms(base)).toBe("مناسبة: تم تأكيد حجزك. أكّدت القاعة الحجز.");
  });
});

describe("escapeHtml", () => {
  it("escapes the five HTML characters", () => {
    expect(escapeHtml(`&<>"'`)).toBe("&amp;&lt;&gt;&quot;&#39;");
  });
});
