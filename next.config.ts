import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cache Components is deliberately OFF for hackathon speed: with it on, any
  // uncached data access outside <Suspense> fails the build. Re-enable later with
  // `cacheComponents: true, partialPrefetching: true` if you want PPR.

  // No floating developer button over the app during a demo. Errors still show up.
  devIndicators: false,

  // Let tunnels (cloudflared / ngrok / localtunnel) load dev assets + HMR, so
  // you can demo from a phone or share a link while running `npm run dev`.
  allowedDevOrigins: [
    "*.trycloudflare.com",
    "*.ngrok-free.app",
    "*.ngrok-free.dev",
    "*.ngrok.app",
    "*.ngrok.io",
    "*.loca.lt",
  ],

  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
