import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Session and date filters make every screen request-scoped. Leaving Cache
  // Components off avoids caching operator data across accounts.
  serverExternalPackages: ["exceljs", "bcryptjs", "@prisma/client", "prisma"],
  experimental: {
    serverActions: {
      bodySizeLimit: "12mb",
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
