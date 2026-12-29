import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@musta/auth-types", "@musta/auth-core", "@musta/auth-server", "@musta/auth-config"],
  outputFileTracingRoot: path.resolve(__dirname, ".."),
  turbopack: { root: path.resolve(__dirname, "..") },
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
