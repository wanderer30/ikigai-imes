import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  productionBrowserSourceMaps: false,
  transpilePackages: ["@mes/shared", "@mes/store"],
  serverExternalPackages: ["bonjour-service", "multicast-dns"],
  experimental: {
    webpackMemoryOptimizations: true,
    // Cap build worker parallelism — default scales to CPU count, which on
    // an 8-core/16GB machine spawns enough workers to exhaust RAM and hard-
    // crash the host mid-build. Override via env var if more headroom exists.
    cpus: Number(process.env.NEXT_BUILD_WORKERS) || 2,
  },
};

export default nextConfig;
