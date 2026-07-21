import type { NextConfig } from "next";
import path from "path";

const nextConfig: NextConfig = {
  // Vercel demo — do not use standalone (that is for the local .exe package)
  productionBrowserSourceMaps: false,
  outputFileTracingRoot: path.join(__dirname, "../.."),
  transpilePackages: ["@mes/shared", "@mes/store", "@mes/ui"],
  experimental: {
    webpackMemoryOptimizations: true,
    cpus: Number(process.env.NEXT_BUILD_WORKERS) || 2,
  },
  webpack: (config) => {
    config.resolve.alias = {
      ...config.resolve.alias,
      "@prisma/client": path.join(__dirname, "src/lib/prisma-enums.ts"),
    };
    return config;
  },
};

export default nextConfig;
