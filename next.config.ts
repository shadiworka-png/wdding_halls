import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security/headers";

const dev = process.env.NODE_ENV !== "production";

const nextConfig: NextConfig = {
  // Self-contained server bundle for the production Docker image (Dockerfile).
  output: "standalone",
  poweredByHeader: false,
  experimental: {
    // Enables forbidden() so server guards can answer 403.
    authInterrupts: true,
    // Hall photos (compressed in the browser) and legal documents are uploaded
    // through server actions; the services enforce the real per-file limits.
    serverActions: { bodySizeLimit: "12mb" },
  },
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [
      { protocol: "https", hostname: "picsum.photos" },
      { protocol: "https", hostname: "fastly.picsum.photos" },
    ],
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders({ dev }) }];
  },
};

export default nextConfig;
