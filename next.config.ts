import type { NextConfig } from "next";

/**
 * Photos farmers upload are served from the Supabase bucket. Only that one
 * bucket on the project's own host is allowed through the image optimiser.
 * Without the Supabase address (the demo on a clean machine), there is none.
 */
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const photoHost = supabaseUrl ? new URL(supabaseUrl) : null;
const localStack = photoHost ? ["127.0.0.1", "localhost"].includes(photoHost.hostname) : false;

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // AVIF first: about half the bytes of WebP for the same photograph.
    formats: ["image/avif", "image/webp"],
    remotePatterns: photoHost ? [new URL(`${photoHost.origin}/storage/v1/object/public/farm-photos/**`)] : [],
    // The local Supabase stack runs on this machine; the optimiser refuses
    // local addresses unless told. Never on the hosted project.
    dangerouslyAllowLocalIP: localStack,
  },
  experimental: {
    serverActions: {
      // One shrunk photo (at most 3 MB) and the form's own bytes.
      bodySizeLimit: "4mb",
    },
  },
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
