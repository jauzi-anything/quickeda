import type { NextConfig } from "next";

// Static export only: the VPS serves plain files, no Node.js process (ADR-006).
const nextConfig: NextConfig = {
  output: "export",
  reactStrictMode: true,
  poweredByHeader: false,
  images: { unoptimized: true },
  transpilePackages: ["@quick-eda/core"],
};

export default nextConfig;
