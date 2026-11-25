import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: { root: process.cwd() },
  async redirects() {
    return [{ source: "/", destination: "/it", permanent: false }];
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "media.on-gadget.com" },
      { protocol: "https", hostname: "w99cualo4tspebtl.public.blob.vercel-storage.com", pathname: "/workspaces/tbjcDiJpZCs065xbRAjUi0kiZBVS0d3O/products/**" },
    ],
  },
};

export default nextConfig;
