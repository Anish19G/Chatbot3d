import type { Metadata, Viewport } from "next";
import { Figtree } from "next/font/google";
import "./globals.css";
import { THEME_INIT } from "@/lib/themeInit";

// Self-hosted at build time: no request to Google at page load, so the font
// no longer blocks rendering or the scripts that start the 3D scene.
const figtree = Figtree({
  subsets: ["latin"],
  weight: ["400", "500", "600", "800"],
  display: "swap",
  variable: "--font-figtree",
});

const GPU_WARMUP = `requestAnimationFrame(function(){setTimeout(function(){try{
var gl=document.createElement("canvas").getContext("webgl2",{antialias:true,powerPreference:"high-performance"});
var x=gl&&gl.getExtension("WEBGL_lose_context");x&&x.loseContext();}catch(e){}},0)})`;

export const metadata: Metadata = {
  title: "Aura",
  description:
    "Aura is an AI agent that answers calls, replies to messages and hands over to your team when it matters.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#fbf6f0" },
    { media: "(prefers-color-scheme: dark)", color: "#0e0c12" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // suppressHydrationWarning: THEME_INIT sets data-theme before React loads.
    <html lang="en" className={figtree.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT }} />
      </head>
      {/* Browser extensions (e.g. Grammarly) inject attributes on <body>
          before React hydrates; ignore those attribute mismatches. */}
      <body suppressHydrationWarning>
        {/* GPU warm-up: the browser's first WebGL context is very slow to
            create (0.7-2.5s on some laptops) and blocks the page. Creating a
            throwaway one right after first paint — while the JS bundles are
            still downloading — makes the scene's real context near-instant. */}
        <script dangerouslySetInnerHTML={{ __html: GPU_WARMUP }} />
        {children}
      </body>
    </html>
  );
}
