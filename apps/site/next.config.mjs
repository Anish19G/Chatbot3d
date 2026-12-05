/**
 * Next.js configuration.
 *
 * The site is fully static (output: "export"): `npm run build` writes plain
 * files to /out that any static host can serve (Vercel, Netlify, S3,
 * Cloudflare Pages). The chatbot talks to the Aura API directly from the
 * browser, so the site itself needs no server.
 *
 * PREVIEW=1 -> relative asset paths, for hosting /out in a sub-folder.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";

const isPreview = process.env.PREVIEW === "1";

// This app lives in an npm workspace; pin the tracing root to the monorepo
// root (aura-platform/) so Next doesn't have to guess between lockfiles.
const monorepoRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  outputFileTracingRoot: monorepoRoot,
  reactStrictMode: true,
  images: { unoptimized: true },
  ...(isPreview ? { assetPrefix: "./" } : {}),
};

export default nextConfig;
