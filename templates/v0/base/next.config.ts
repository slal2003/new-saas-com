import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The Dockerfile's runner stage copies .next/standalone.
  output: "standalone",
};

export default nextConfig;
