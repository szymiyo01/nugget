import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@nuggetai/core"],
  async rewrites() {
    return { beforeFiles: [{ source: "/", destination: "/landing.html" }] };
  },
};
export default config;
