import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Enables forbidden() so server guards can answer 403.
    authInterrupts: true,
    // Hall photos (compressed in the browser) and legal documents are uploaded
    // through server actions; the services enforce the real per-file limits.
    serverActions: { bodySizeLimit: "12mb" },
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "picsum.photos" },
      { protocol: "https", hostname: "fastly.picsum.photos" },
    ],
  },
};

export default nextConfig;
