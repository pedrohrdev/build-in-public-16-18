import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  images: { unoptimized: true },
  allowedDevOrigins: [
    "127.0.0.1",
    "ais-dev-fst5s6yo3vf5fjumsykpxk-789878244031.us-east1.run.app",
    "ais-dev-ck2huno6wgaezrpkbzgm65-660389145527.us-west2.run.app",
  ],
};

export default nextConfig;
