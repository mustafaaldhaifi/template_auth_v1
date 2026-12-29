import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@mustafaaldhaifi/auth-types", "@mustafaaldhaifi/auth-core", "@mustafaaldhaifi/auth-server", "@mustafaaldhaifi/auth-config"],
  outputFileTracingRoot: path.resolve(__dirname, ".."),
  turbopack: { root: path.resolve(__dirname, "..") },
  cacheComponents: true,
  partialPrefetching: true,
};

export default nextConfig;
