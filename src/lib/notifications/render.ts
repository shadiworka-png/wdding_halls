import { t } from "@/lib/i18n";
import { safeHref } from "./channels";

/**
 * Email and SMS text for one notification. Pure, so it can be unit-tested and
 * reused by any real provider later. Everything user-supplied is escaped.
 */
export type RenderInput = {
  title: string;
  body: string;
  href?: string | null;
  appUrl: string;
};

const ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (c) => ESCAPES[c]!);
}

function absoluteUrl(appUrl: string, href: string): string {
  return `${appUrl.replace(/\/+$/, "")}${href}`;
}

export function renderEmail(input: RenderInput): { subject: string; html: string; text: string } {
  const m = t.notificationEmail;
  const href = safeHref(input.href);
  const link = href ? absoluteUrl(input.appUrl, href) : null;
  const prefs = absoluteUrl(input.appUrl, "/profile#notifications");
  const subject = `${input.title} | ${t.app.name}`;
  const paragraphs = input.body
    .split(/\n+/)
    .map((p) => `<p style="margin:0 0 12px">${escapeHtml(p)}</p>`)
    .join("");
  const button = link
    ? `<p style="margin:24px 0"><a href="${escapeHtml(link)}" style="background:#7b2d4f;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;display:inline-block">${escapeHtml(m.open)}</a></p>`
    : "";
  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;background:#fcfaf8;font-family:Tahoma,Arial,sans-serif;color:#1f1a1c">
<div dir="rtl" style="max-width:560px;margin:0 auto;padding:24px 16px">
<p style="font-size:20px;font-weight:bold;margin:0 0 16px">${escapeHtml(t.app.name)}</p>
<div style="background:#ffffff;border-radius:12px;padding:24px;line-height:1.7">
<h1 style="font-size:18px;margin:0 0 16px">${escapeHtml(input.title)}</h1>
${paragraphs}${button}
</div>
<p style="font-size:12px;color:#6b625b;margin:16px 0 0">${escapeHtml(m.footer)} <a href="${escapeHtml(prefs)}" style="color:#6b625b">${escapeHtml(m.managePrefs)}</a></p>
</div>
</body>
</html>`;
  const text = [
    input.title,
    "",
    input.body,
    ...(link ? ["", `${m.open}: ${link}`] : []),
    "",
    `${m.managePrefs}: ${prefs}`,
  ].join("\n");
  return { subject, html, text };
}

/** SMS: brand, title and body on one line, plus the link when there is one. */
export function renderSms(input: RenderInput): string {
  const href = safeHref(input.href);
  const parts = [`${t.app.name}: ${input.title}. ${input.body}`];
  if (href) parts.push(absoluteUrl(input.appUrl, href));
  return parts.join("\n");
}
