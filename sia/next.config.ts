import type { NextConfig } from "next";

// SIA is signed-in only: every screen depends on who is looking, so pages
// render per request. Cache Components (and its prefetching) is off; nothing
// here belongs in a shared static shell.
const nextConfig: NextConfig = {
  // `npm run dev:hosted` builds into its own folder so it can run beside `npm run dev`.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  turbopack: {
    // SIA lives in sia/ inside the website repo; build from here, not the repo root.
    root: __dirname,
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
