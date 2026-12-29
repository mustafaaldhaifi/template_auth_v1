import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@musta/auth-types", "@musta/auth-core"],
  turbopack: { root: path.resolve(__dirname, "..") },
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
