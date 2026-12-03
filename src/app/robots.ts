import type { MetadataRoute } from "next";

/** robots.txt: public pages are indexable; dashboards, accounts and APIs are not. */
export default function robots(): MetadataRoute.Robots {
  const base = process.env.APP_URL ?? "http://localhost:3000";
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/admin",
        "/hall-dashboard",
        "/account",
        "/profile",
        "/notifications",
        "/api/",
        "/after-sign-in",
      ],
    },
    sitemap: `${base}/sitemap.xml`,
  };
}
