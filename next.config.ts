import type { NextConfig } from "next"

const nextConfig: NextConfig = {
  // Native addons (Cua's Rust core) and pg stay outside the server bundle.
  serverExternalPackages: ["@trycua/cua", "pg"],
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
