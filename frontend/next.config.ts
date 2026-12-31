import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  allowedDevOrigins: ["chr.modernlasercut.my.id", "127.0.0.1", "localhost"],
  async rewrites() {
    return [
      {
        source: "/api/proxy/:path*",
        destination: "http://127.0.0.1:3050/api/v1/:path*",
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