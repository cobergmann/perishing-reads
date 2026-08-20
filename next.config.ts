import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Pasted HTML can be large. PDFs no longer come through here at all —
      // they go straight to Supabase Storage from the browser.
      bodySizeLimit: "4mb",
    },
  },
};

export default nextConfig;
