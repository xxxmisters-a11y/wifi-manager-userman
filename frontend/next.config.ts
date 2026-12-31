import type { NextConfig } from "next";

// Origin backend internal untuk proxy /api/proxy (dibaca saat `next build`).
// Di VPS diatur lewat BACKEND_INTERNAL_URL; default = port dev lokal.
const backendInternalUrl = process.env.BACKEND_INTERNAL_URL || "http://127.0.0.1:3050";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["chr.modernlasercut.my.id", "127.0.0.1", "localhost"],
  async rewrites() {
    return [
      {
        source: "/api/proxy/:path*",
        destination: `${backendInternalUrl}/api/v1/:path*`,
      },
    ];
  },
  experimental: {
    instantInsights: {
      validationLevel: 'manual-warning', // Mematikan validasi otomatis
    },
  },
};

export default nextConfig;