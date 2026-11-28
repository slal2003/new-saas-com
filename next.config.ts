import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The Dockerfile's runner stage copies .next/standalone.
  output: "standalone",
  // Template files are read by the scaffold route at runtime.
  outputFileTracingIncludes: {
    "/api/scaffold": ["./templates/**/*"],
  },
};

export default nextConfig;
