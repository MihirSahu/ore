import type { NextConfig } from "next"

// Ore turns off Cache Components so Supabase auth (cookies) works in any
// server component without Suspense boundaries.
const nextConfig: NextConfig = {
  // Ore's preview loads the app through a forwarded port on this address, or
  // through Ore's server at the hosts in ORE_DEV_ORIGINS.
  allowedDevOrigins: ["127.0.0.1", "localhost", ...(process.env.ORE_DEV_ORIGINS?.split(",") ?? [])],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
}

export default nextConfig
